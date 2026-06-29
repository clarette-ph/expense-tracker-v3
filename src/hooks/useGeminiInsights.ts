import { useState, useEffect, useRef, useMemo } from 'react';
import type { Transaction } from '../types'; // Adjust path if needed
import { createClient } from '@supabase/supabase-js';
import { seedCategories, seedContexts } from '../data/mockData'; // <-- Added seedContexts

// Setup Supabase or retrieve API Key as you had before
const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
const DEBOUNCE_MS = 1000;

interface UseGeminiInsightsOptions {
  transactions: Transaction[];
}

interface GeminiInsightsResult {
  financialHealthText: string | null;
  financialHealthError: string | null;
  isFinancialHealthLoading: boolean;
  aiEstimate: number | null;
  isEstimateLoading: boolean;
}

// Helper to call Gemini with timeout as you had before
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

export function useGeminiInsights({ transactions }: UseGeminiInsightsOptions): GeminiInsightsResult {
  // ── Step 2: Instant Cache Initialization (0ms Mount Latency) ─────────────────
  const [financialHealthText, setFinancialHealthText] = useState<string | null>(() => {
    const len = transactions.length;
    const savedTime = localStorage.getItem('ai_time_' + len);
    const COOLDOWN_MS = 1000 * 60 * 15; // 15 minutes
    if (savedTime && (Date.now() - parseInt(savedTime) < COOLDOWN_MS)) {
      return localStorage.getItem('ai_report_' + len);
    }
    return null;
  });

  const [financialHealthError, setFinancialHealthError] = useState<string | null>(null);

  // If cache is valid, skip the loading skeleton entirely!
  const [isFinancialHealthLoading, setIsFinancialHealthLoading] = useState(() => {
    const len = transactions.length;
    const savedTime = localStorage.getItem('ai_time_' + len);
    const COOLDOWN_MS = 1000 * 60 * 15;
    return !(savedTime && (Date.now() - parseInt(savedTime) < COOLDOWN_MS));
  });

  const [aiEstimate, setAiEstimate] = useState<number | null>(() => {
    const len = transactions.length;
    const savedTime = localStorage.getItem('ai_time_' + len);
    const COOLDOWN_MS = 1000 * 60 * 15;
    if (savedTime && (Date.now() - parseInt(savedTime) < COOLDOWN_MS)) {
      const cached = localStorage.getItem('ai_estimate_' + len);
      return cached ? parseFloat(cached) : null;
    }
    return null;
  });

  const [isEstimateLoading, setIsEstimateLoading] = useState(() => {
    const len = transactions.length;
    const savedTime = localStorage.getItem('ai_time_' + len);
    const COOLDOWN_MS = 1000 * 60 * 15;
    return !(savedTime && (Date.now() - parseInt(savedTime) < COOLDOWN_MS));
  });

  const fetchLockRef = useRef(false);
  const retriesRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const txRef = useRef(transactions);
  txRef.current = transactions;

  const runInsights = async (txs: Transaction[]) => {
    if (fetchLockRef.current) {
      return; 
    }
    
    if (!GEMINI_API_KEY) {
      console.error('useGeminiInsights: VITE_GEMINI_API_KEY is not set');
      setFinancialHealthError('AI insights unavailable: API key not configured.');
      return;
    }

    fetchLockRef.current = true;

    const today = new Date();
    const thisMonthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const currentMonthTxs = txs.filter(t => t.date.startsWith(thisMonthPrefix));

    // Calculate current week's dates (Monday to Sunday) in local Vietnam time (UTC+7)
    const localDate = new Date(new Date().getTime() + 7 * 60 * 60 * 1000);
    const day = localDate.getDay();
    const dayOffset = day === 0 ? -6 : 1 - day;
    const monday = new Date(localDate.getFullYear(), localDate.getMonth(), localDate.getDate() + dayOffset);
    
    const weekStrs: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      weekStrs.push(d.toISOString().split('T')[0]);
    }

    setIsFinancialHealthLoading(true);
    setIsEstimateLoading(true);
    setFinancialHealthError(null);
    
    // === COOLDOWN CACHE CHECK ===
    const CACHE_KEY = 'ai_report_' + txs.length; 
    const CACHE_EST_KEY = 'ai_estimate_' + txs.length;
    const CACHE_TIME_KEY = 'ai_time_' + txs.length;
    const COOLDOWN_MS = 1000 * 60 * 15; // 15 minutes

    const savedReport = localStorage.getItem(CACHE_KEY);
    const savedEstimate = localStorage.getItem(CACHE_EST_KEY);
    const savedTime = localStorage.getItem(CACHE_TIME_KEY);

    if (savedReport && savedTime && (Date.now() - parseInt(savedTime) < COOLDOWN_MS)) {
      setFinancialHealthText(savedReport); 
      if (savedEstimate) {
        setAiEstimate(parseFloat(savedEstimate));
      }
      setIsFinancialHealthLoading(false);
      setIsEstimateLoading(false); 
      fetchLockRef.current = false; 
      return; 
    }

    try {
      // ── Step 3: Upgraded Witty, Data-Driven System Prompt ──────────────────
      const healthRaw = await callGeminiWithTimeout(
        `You are a witty, slightly sarcastic financial mentor who gives brutal but deeply insightful advice. 
        Analyze the following transactions for this month, with a STRICT focus on the CURRENT WEEK (Current Week Dates: ${JSON.stringify(weekStrs)}).
        CRITICAL RULES:
        1. CATEGORY BOUNDARIES: Keep categories strictly separated. "Grab Bike", "Grab Car", and "Xanh SM" belong to the Transport category and are entirely separate from eating out or food spending.
        2. CONTEXT AWARENESS: 
          - Analyze the "context" field (Personal, Partner, Friends, Family, Hustle, Work) to make specific observations about WHO they spend their money with (e.g., spending too much with "Work" - colleagues on lunches, or expensive dates with their "Partner" - "Bông" or "Tẻo").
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
        
Transactions: ${JSON.stringify(currentMonthTxs.map(t => {
          // Resolve the category ID into a readable name so Gemini understands the context
          const catName = seedCategories.find(c => c.id === t.category_id)?.name || 'Expense';
            const ctxName = seedContexts.find(c => c.id === t.context_id)?.name || 'Personal';
          return { 
            type: t.type, 
            amount: t.amount, 
            category: catName, // Sends "Transport" instead of "cat-exp-1"
            context: ctxName,   // Sends "Work" instead of "ctx-6"
            description: t.description, 
            date: t.date 
          };
        }))}`
      );

      await new Promise(resolve => setTimeout(resolve, 1500));

      const estimateRaw = await callGeminiWithTimeout(
        `You are a financial forecasting model. Based on the following full transaction history, predict the final month-over-month percentage change for the current month by the end of the month. Consider spending trends and patterns. Return ONLY a number (e.g. 20 or -15). No symbols, no explanation, no units.\n\nTransaction history: ${JSON.stringify(txs.map(t => ({ type: t.type, amount: t.amount, date: t.date })))}`
      );

      setFinancialHealthText(healthRaw || null);
      setIsFinancialHealthLoading(false);

      const parsed = parseFloat(estimateRaw.replace(/[^0-9.\-]/g, ''));
      const finalEstimate = isFinite(parsed) ? parsed : null;
      setAiEstimate(finalEstimate);
      setIsEstimateLoading(false);

      if (healthRaw) {
        localStorage.setItem(CACHE_KEY, healthRaw);
        if (finalEstimate !== null) {
          localStorage.setItem(CACHE_EST_KEY, finalEstimate.toString());
        }
        localStorage.setItem(CACHE_TIME_KEY, Date.now().toString());
      }

      retriesRef.current = 0;
    } catch (err) {
      console.error('useGeminiInsights error:', err);
      setIsFinancialHealthLoading(false);
      setIsEstimateLoading(false);
      setFinancialHealthError('Failed to load financial health report. Please try again.');
    } finally {
      fetchLockRef.current = false; 
    }
  };

// Keep track of whether we have fetched during this mount session
  const hasFetchedRef = useRef(false);
  const prevCountRef = useRef(transactions.length);

  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    retriesRef.current = 0;

    // 1. If the user added or deleted a transaction, invalidate the cache and force-re-fetch
    if (transactions.length !== prevCountRef.current) {
      prevCountRef.current = transactions.length;
      hasFetchedRef.current = true;
      
      // Reset state to force a fresh load
      setFinancialHealthText(null);
      setAiEstimate(null);
      setIsFinancialHealthLoading(true);
      setIsEstimateLoading(true);
      
      runInsights(transactions);
      return;
    }

    // 2. If we already fetched or if we successfully loaded a valid cache on startup, skip
    if (hasFetchedRef.current || financialHealthText) {
      return;
    }

    // 3. Otherwise, queue up the AI fetch
    debounceTimerRef.current = setTimeout(() => {
      hasFetchedRef.current = true;
      runInsights(txRef.current);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [transactions, financialHealthText]); // Removed isFinancialHealthLoading to prevent blocking

  return { 
    financialHealthText, 
    financialHealthError, 
    isFinancialHealthLoading, 
    aiEstimate, 
    isEstimateLoading 
  };
}