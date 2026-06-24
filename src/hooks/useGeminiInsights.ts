import { useState, useEffect, useRef } from 'react';
import type { Transaction } from '../types';

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
const GEMINI_URL = GEMINI_API_KEY
  ? `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${GEMINI_API_KEY}`
  : '';

const DEBOUNCE_MS = 3500;
const RETRY_INTERVAL_MS = 30 * 60 * 1000;
const MAX_RETRIES = 3;
const TIMEOUT_MS = 15000;

async function callGeminiWithTimeout(prompt: string): Promise<string> {
  if (!GEMINI_API_KEY) throw new Error('VITE_GEMINI_API_KEY is not configured');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}`);
    const data = await res.json();
    return (data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '').trim();
  } finally {
    clearTimeout(timer);
  }
}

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

export function useGeminiInsights({ transactions }: UseGeminiInsightsOptions): GeminiInsightsResult {
  const [financialHealthText, setFinancialHealthText] = useState<string | null>(null);
  const [financialHealthError, setFinancialHealthError] = useState<string | null>(null);
  const [isFinancialHealthLoading, setIsFinancialHealthLoading] = useState(false);
  const [aiEstimate, setAiEstimate] = useState<number | null>(null);
  const [isEstimateLoading, setIsEstimateLoading] = useState(false);
  const fetchLockRef = useRef(false);

  const retriesRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const txRef = useRef(transactions);
  txRef.current = transactions;

  const runInsights = async (txs: Transaction[]) => {
    // 1. If a request is already running, completely ignore any new attempts to run
    if (fetchLockRef.current) {
      return; 
    }
    
    if (!GEMINI_API_KEY) {
      console.error('useGeminiInsights: VITE_GEMINI_API_KEY is not set');
      setFinancialHealthError('AI insights unavailable: API key not configured.');
      return;
    }

    // 2. Lock the engine so React can't double-fire it
    fetchLockRef.current = true;

    const today = new Date();
    const thisMonthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const currentMonthTxs = txs.filter(t => t.date.startsWith(thisMonthPrefix));

    setIsFinancialHealthLoading(true);
    setIsEstimateLoading(true);
    setFinancialHealthError(null);
    
    // === START COOLDOWN CACHE ===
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
      fetchLockRef.current = false; // Release lock
      return; 
    }
    // === END COOLDOWN CACHE ===
try {
      // 1. Fetch the text report first
      const healthRaw = await callGeminiWithTimeout(
        `You are a financial advisor. Based on the following transactions for this month, write a single clinical sentence of financial advice in under 35 words. Be direct and objective. Do not use filler phrases. Simplify large amounts like '9,083,428' into '9M' or '9 million'. Use plain, simple English. Avoid complex jargon or flowery adjectives. Use a direct, objective, inspiring, and strictly professional tone of voice. \n\nTransactions: ${JSON.stringify(currentMonthTxs.map(t => ({ type: t.type, amount: t.amount, category: t.category_id, description: t.description, date: t.date })))}`
      );

      // 2. Pause for 1.5 seconds to clear Google's concurrency filter
      await new Promise(resolve => setTimeout(resolve, 1500));

      // 3. Fetch the percentage estimate
      const estimateRaw = await callGeminiWithTimeout(
        `You are a financial forecasting model. Based on the following full transaction history, predict the final month-over-month percentage change for the current month by end of month. Consider spending trends and patterns. Return ONLY a number (e.g. 20 or -15). No symbols, no explanation, no units.\n\nTransaction history: ${JSON.stringify(txs.map(t => ({ type: t.type, amount: t.amount, date: t.date })))}`
      );

      setFinancialHealthText(healthRaw || null);
      setIsFinancialHealthLoading(false);

      const parsed = parseFloat(estimateRaw.replace(/[^0-9.\-]/g, ''));
      const finalEstimate = isFinite(parsed) ? parsed : null;
      setAiEstimate(finalEstimate);
      setIsEstimateLoading(false);

      // Save both to memory for next time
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
      // 3. Always release the lock when finished, even if it fails
      fetchLockRef.current = false; 
    }
  };

useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    retriesRef.current = 0;

    // Safety guard to prevent continuous background requests
    if (financialHealthText || isFinancialHealthLoading) {
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      runInsights(txRef.current);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [transactions, financialHealthText, isFinancialHealthLoading]);

  // Make sure your hook actually closes out its return values and itself:
  return { 
    financialHealthText, 
    financialHealthError, 
    isFinancialHealthLoading, 
    aiEstimate, 
    isEstimateLoading 
  };
} // <--- THIS is the closing brace for the whole hook function that esbuild was missing!