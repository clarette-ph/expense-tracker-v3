import { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { Transaction } from '../types';

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
const DEBOUNCE_MS = 1000;

// === PASTE BOTH HELPER FUNCTIONS RIGHT HERE ===
const getCategoryNameById = (id: string) => {
  if (id === 'cat-exp-1') return 'Transport';
  if (id === 'cat-exp-2') return 'Food';
  if (id === 'cat-exp-3') return 'Groceries';
  if (id === 'cat-exp-4') return 'Personal Care';
  if (id === 'cat-exp-5') return 'Beauty';
  if (id === 'cat-exp-6') return 'Health';
  if (id === 'cat-exp-7') return 'Home';
  if (id === 'cat-exp-8') return 'Pets';
  if (id === 'cat-exp-9') return 'Leisure';
  if (id === 'cat-exp-10') return 'Gadgets';
  if (id === 'cat-exp-11') return 'Subscriptions';
  if (id === 'cat-exp-12') return 'Gifts';
  if (id === 'cat-exp-13') return 'Savings';
  if (id === 'cat-exp-14') return 'Work';
  if (id === 'cat-income-1') return 'Salary';
  if (id === 'cat-income-2') return 'Side Hustle';
  if (id === 'cat-income-3') return 'Affiliate';
  if (id === 'cat-income-4') return 'Partner Support';
  if (id === 'cat-income-5') return 'Family Support';
  if (id === 'cat-income-6') return 'Bonus';
  return 'Expense';
};

const getContextNameById = (id: string) => {
  if (id === 'ctx-1') return 'Personal';
  if (id === 'ctx-2') return 'Partner';
  if (id === 'ctx-3') return 'Friends';
  if (id === 'ctx-4') return 'Family';
  if (id === 'ctx-5') return 'Hustle';
  if (id === 'ctx-6') return 'Work';
  return 'Personal';
};

// Initialize Supabase client
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string
);

interface UseGeminiInsightsOptions {
  transactions: Transaction[];
  savingsGoal?: string;
}

interface GeminiInsightsResult {
  financialHealthText: string | null;
  financialHealthError: string | null;
  isFinancialHealthLoading: boolean;
  aiEstimate: number | null;
  isEstimateLoading: boolean;
}

async function callGeminiWithTimeout(prompt: string): Promise<string> {
  const model = "gemini-3.1-flash-lite";
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "text/plain" },
      }),
    }
  );
  if (!resp.ok) throw new Error(`Gemini Error: ${resp.status}`);
  const data = await resp.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

export function useGeminiInsights({ transactions, savingsGoal = '' }: UseGeminiInsightsOptions): GeminiInsightsResult {
  const cleanGoalKey = (savingsGoal || '').replace(/[^a-zA-Z0-9]/g, '');
  const todayObj = new Date();
  const monthPrefix = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}`;

  // A. Unique transaction fingerprint (captures any additions, deletions, or edits to amount/date/category/context)
  const txsFingerprint = transactions.reduce((s, t) => s + t.id + t.amount + t.date + t.category_id + t.context_id, "");

  // B. Calculate stable monthly salary (to detect new salary logged)
  const stableIncomes = transactions.filter(t => t.type === 'income' && t.category_id === 'cat-income-1');
  const totalStable = stableIncomes.reduce((s, t) => s + t.amount, 0);
  const EST_CACHE_KEY = 'ai_estimate_' + monthPrefix + '_' + cleanGoalKey + '_' + totalStable;
  const REPORT_CACHE_KEY = 'ai_report_' + transactions.length + '_' + txsFingerprint + '_' + monthPrefix + '_' + cleanGoalKey;

  // 1. Initialize Health Text instantly from localStorage on startup (no loading screens!)
  const [financialHealthText, setFinancialHealthText] = useState<string | null>(() => {
    const cachedFp = localStorage.getItem('ai_txs_fingerprint');
    if (cachedFp === txsFingerprint) {
      return localStorage.getItem('ai_report_' + cleanGoalKey);
    }
    return null;
  });

  const [financialHealthError, setFinancialHealthError] = useState<string | null>(null);

  // Skip loading skeleton if the cache is already valid on startup
  const [isFinancialHealthLoading, setIsFinancialHealthLoading] = useState(() => {
    const cachedFp = localStorage.getItem('ai_txs_fingerprint');
    return cachedFp !== txsFingerprint;
  });

  // 2. Initialize Budget Estimate instantly from localStorage on startup
  const [aiEstimate, setAiEstimate] = useState<number | null>(() => {
    const savedTime = localStorage.getItem('ai_time_est_' + monthPrefix + '_' + cleanGoalKey);
    const cachedSalary = localStorage.getItem('ai_salary_' + monthPrefix + '_' + cleanGoalKey);
    if (savedTime && Number(cachedSalary) === totalStable) {
      const cached = localStorage.getItem('ai_estimate_' + cleanGoalKey);
      return cached ? parseFloat(cached) : null;
    }
    return null;
  });

  // Skip loading skeleton if the budget cache is already valid on startup
  const [isEstimateLoading, setIsEstimateLoading] = useState(() => {
    const savedTime = localStorage.getItem('ai_time_est_' + monthPrefix + '_' + cleanGoalKey);
    const cachedSalary = localStorage.getItem('ai_salary_' + monthPrefix + '_' + cleanGoalKey);
    return !(savedTime && Number(cachedSalary) === totalStable);
  });

  const fetchLockRef = useRef(false);
  const txRef = useRef(transactions);
  txRef.current = transactions;

  // ── Symmetrical Caching Refs ──────────────────────────────────────────────
  const initialLoadDoneRef = useRef(false);
  const prevGoalRef = useRef(savingsGoal);

  // Re-fetch or load from Supabase Cache intelligently
  useEffect(() => {
    let active = true; // ── Add this line right here!
    // A. If you edit your savings goal, reset the lock to force a fresh budget calculation
    const goalChanged = savingsGoal !== prevGoalRef.current;
    prevGoalRef.current = savingsGoal;

    if (goalChanged) {
      initialLoadDoneRef.current = false;
      setFinancialHealthText(null);
      setAiEstimate(null);
      setIsFinancialHealthLoading(true);
      setIsEstimateLoading(true);
    }

    // B. If transactions are still loading from Supabase on startup, wait
    if (transactions.length === 0) {
      return;
    }

    // C. If we already executed our initial load, lock the hook to prevent daily logs from wasting tokens
    if (initialLoadDoneRef.current) {
      return;
    }

    const loadAndSyncCache = async () => {
      if (fetchLockRef.current) return;
      fetchLockRef.current = true;

      try {
        const { data: cacheRow, error: fetchErr } = await supabase
          .from('ai_cache')
          .select('*')
          .eq('id', 'current_insight')
          .maybeSingle();

        if (fetchErr) {
          console.error('Error fetching Supabase AI cache:', fetchErr.message);
        }

        const currentCount = txRef.current.length;
        const hasCachedReport = localStorage.getItem('ai_report_' + currentCount + '_' + monthPrefix + '_' + cleanGoalKey);
        const hasCachedEst = localStorage.getItem('ai_estimate_' + monthPrefix + '_' + cleanGoalKey);

        if (cacheRow && cacheRow.goal_key === cleanGoalKey && cacheRow.updated_at && cacheRow.updated_at.startsWith(monthPrefix) && active) {
          const loadedReport = hasCachedReport || cacheRow.report_text;
          const loadedEst = hasCachedEst || cacheRow.estimate_value;

          setFinancialHealthText(loadedReport);
          setAiEstimate(loadedEst ? parseFloat(loadedEst) : null);
          setIsFinancialHealthLoading(false);
          setIsEstimateLoading(false);
          fetchLockRef.current = false;
          initialLoadDoneRef.current = true; // Lock further daily logs

          // Save loaded values locally to lock them on the client side
          localStorage.setItem('ai_txs_fingerprint', txsFingerprint);
          localStorage.setItem('ai_report_' + cleanGoalKey, loadedReport || '');
          if (loadedEst) {
            localStorage.setItem('ai_estimate_' + cleanGoalKey, String(loadedEst));
            localStorage.setItem('ai_salary_' + monthPrefix + '_' + cleanGoalKey, String(totalStable));
            localStorage.setItem('ai_time_est_' + monthPrefix + '_' + cleanGoalKey, Date.now().toString());
          }
          return;
        }

        if (!GEMINI_API_KEY) {
          if (active) setFinancialHealthError('AI insights unavailable: API key missing.');
          fetchLockRef.current = false;
          return;
        }

        if (active) {
          setIsFinancialHealthLoading(true);
          setIsEstimateLoading(true);
        }

        const todayObj = new Date();
        const thisMonthPrefix = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, '0')}`;
        const currentMonthTxs = txRef.current.filter(t => t.date.startsWith(thisMonthPrefix));

        const localDate = new Date(new Date().getTime() + 7 * 60 * 60 * 1000);
        const day = localDate.getDay();
        const dayOffset = day === 0 ? -6 : 1 - day;
        const monday = new Date(localDate.getFullYear(), localDate.getMonth(), localDate.getDate() + dayOffset);
        
        const weekStrs: string[] = [];
        for (let i = 0; i < 7; i++) {
          const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
          weekStrs.push(d.toISOString().split('T')[0]);
        }

        const healthRaw = await callGeminiWithTimeout(
          `You are a witty, slightly sarcastic financial mentor who gives brutal but deeply insightful advice. 
        Analyze the following transactions for this month, with a STRICT focus on the CURRENT WEEK (Current Week Dates: ${JSON.stringify(weekStrs)}).
        
        CRITICAL RULES:
        1. CATEGORY BOUNDARIES: Keep categories strictly separated. "Grab Bike", "Grab Car", and "Xanh SM" belong to the Transport category and are entirely separate from eating out or food spending.
        2. CONTEXT AWARENESS: 
          - Analyze the "context" field (Personal, Partner, Friends, Family, Hustle, Work) to make specific observations about WHO they spend their money with (e.g., spending too much with "Work" - colleagues on lunches, or expensive dates with their "Partner" - "Bông" or "Tẻo"). This "context" field indicates who else is involved in the transactions.
          - Ensure natural phrasing (i.e. avoid quoting context names in the advice, such as "You're spending 12M on your "Parter"). 
          - If the partner's name is "Bông", refer to this person as "Bông", "your boyfriend", "your partner". If the partner's name is "Tẻo", refer to this person as "Tẻo", "your girlfriend", "your partner" or "your baby".
        3. WEEKLY FOCUS: Your primary analysis must be on spending occurring strictly within the CURRENT WEEK (Dates: ${JSON.stringify(weekStrs)}).
        4. WEEK-OVER-WEEK COMPARISONS: Analyze the other transactions of the month to draw week-over-week comparisons (e.g. "Your food spending this week is double what you spent in the previous two weeks combined," "Great job keeping expenses this week 40% lower than last week"). Only include this if there's some significant or noticeable spending behaviour that user should pay attention to.
        5. USER CONTEXT & REASONABLE CRITICISM: Criticize reasonably based on typical human budgets instead of blindly roasting. Take the user's specific life context into account:
           - They are extremely busy and have NO TIME TO COOK (so eating out or ordering food is expected and necessary, if spending like 50-75k/meal, but criticize if they go for excessively expensive fine dining instead of standard meals).
           - They MUST travel to work by Grab Bike (so Grab Bike transit is a necessary daily expense).
           - Their boyfriend supports their morning rides (meaning morning commutes are free, but afternoon commutes are paid).
           - Do not criticise necessities that are important to a person in their 20s, actively working to earn and save enough for their future.
        
        Find the user's biggest spending category or any notable patterns (like high food spending, multiple subscriptions, or outstanding debts).
        
        Write a single highly engaging, punchy sentence (under 45 words) that seamlessly merges a clever, fun financial quote or sarcastic insight with their ACTUAL weekly transaction data. 
        
        Example style:
        - "Your subscription list is currently longer than your sleep schedule (150k on Netflix this week). Time to audit."
        - "You spent 1.5M on dates with Bông this month. Love is expensive, but your wallet doesn't have to pay the ultimate price."
        - "Lending 300k to your friend Anne is generous, but spending 1.5M on lunches with coworkers is just feeding the corporate machine."

        Be specific, fun, and use their actual numbers and categories. Do not use generic filler words.
          
          Monthly Transactions: ${JSON.stringify(currentMonthTxs.map(t => {
            const catName = getCategoryNameById(t.category_id);
            const ctxName = getContextNameById(t.context_id);
            return { 
              type: t.type, 
              amount: t.amount, 
              category: catName,
              context: ctxName,
              description: t.description, 
              date: t.date 
            };
          }))}`
        );

        await new Promise(resolve => setTimeout(resolve, 1500));

        // 1. Calculate Stable Monthly Income (Salary - cat-income-1)
        const stableIncomes = txRef.current.filter(t => t.type === 'income' && t.category_id === 'cat-income-1');
        const totalStable = stableIncomes.reduce((s, t) => s + t.amount, 0);
        const stableSalary = stableIncomes.length > 0 ? totalStable : 6000000; // Default fallback to 6M if no salary logged

        // 2. Calculate Unstable Monthly Income (Affiliate, Side Hustle, Supports, Bonus)
        const unstableIncomes = txRef.current.filter(t => t.type === 'income' && t.category_id !== 'cat-income-1');
        const totalUnstable = unstableIncomes.reduce((s, t) => s + t.amount, 0);

        // Ask Gemini to optimize a monthly spending budget, educating it on income stability
        const estimateRaw = await callGeminiWithTimeout(
          `You are an AI financial forecasting and budgeting model.
          The user has specified a savings goal: "${savingsGoal}".
          
          INCOME STABILITY DATA:
          - Stable Monthly Income (Guaranteed Salary): ${stableSalary}đ
          - Unstable Monthly Income (Fluctuating side hustles, family/partner support, affiliate): ${totalUnstable}đ
          
          CRITICAL BUDGETING RULE: 
          When calculating their optimized monthly spending budget, anchor their essential expenses strictly to their stable Salary. Do not rely heavily on their unstable income to fund their daily life or savings goal, as it can fluctuate. Budget carefully and conservatively, treating unstable income as a temporary savings booster rather than guaranteed spending money.
          
          Return ONLY the final calculated monthly spending limit as a single positive number (e.g. 6000000 or 8500000). No currency symbols, no explanation, no units.

          Transaction history: ${JSON.stringify(txRef.current.map(t => ({ type: t.type, amount: t.amount, date: t.date })))}`
        );

        const numberMatch = estimateRaw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
        const parsed = numberMatch ? parseFloat(numberMatch[0]) : NaN;
        const finalEstimate = isFinite(parsed) ? parsed : null;

        if (active) {
          setFinancialHealthText(healthRaw || null);
          setAiEstimate(finalEstimate);
          setIsFinancialHealthLoading(false);
          setIsEstimateLoading(false);
          initialLoadDoneRef.current = true; // Lock further daily logs
        }

        if (healthRaw) {
          localStorage.setItem('ai_report_' + cleanGoalKey, healthRaw);
          localStorage.setItem('ai_txs_fingerprint', txsFingerprint); // Locks the health report to your current transaction fingerprint
          
          if (finalEstimate !== null) {
            localStorage.setItem('ai_estimate_' + cleanGoalKey, finalEstimate.toString());
            localStorage.setItem('ai_salary_' + monthPrefix + '_' + cleanGoalKey, String(totalStable)); // Locks budget to stable salary
            localStorage.setItem('ai_time_est_' + monthPrefix + '_' + cleanGoalKey, Date.now().toString()); // Locks budget to current month
          }
        }

        await supabase.from('ai_cache').upsert({
          id: 'current_insight',
          report_text: healthRaw,
          estimate_value: finalEstimate,
          tx_count: currentCount,
          goal_key: cleanGoalKey,
          updated_at: new Date().toISOString()
        });

      } catch (err) {
        console.error('useGeminiInsights error:', err);
        if (active) {
          setIsFinancialHealthLoading(false);
          setIsEstimateLoading(false);
          setFinancialHealthError('Failed to load financial health report. Please try again.');
        }
      } finally {
        fetchLockRef.current = false;
      }
    };

    const timer = setTimeout(() => {
      loadAndSyncCache();
    }, DEBOUNCE_MS);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [txsFingerprint, savingsGoal, monthPrefix]); // Trigger strictly on goal edits, transaction additions, deletions, or month rollover!

  return { 
    financialHealthText, 
    financialHealthError, 
    isFinancialHealthLoading, 
    aiEstimate, 
    isEstimateLoading 
  };
}