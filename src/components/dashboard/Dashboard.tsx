import { useState, useMemo } from 'react';
import { useAppState, useRefresh } from '../../App';
import type { Transaction } from '../../types';
import {
  formatCurrency,
  formatCurrencyShort,
  getTodayStr,
  calculateBalance,
  calculateDailyIncome,
  calculateDailyExpense,
  getWeekDays,
  dateToStr,
  formatDate,
  getUpcomingRecurring,
} from '../../lib/utils';
import { createClient } from '@supabase/supabase-js';
import Modal from '../shared/Modal';
import { getIcon } from '../../lib/icons';
import TransactionModal from '../transactions/TransactionModal';
import { Calendar, TrendingDown, AlertTriangle, RefreshCw } from 'lucide-react';
import { useGeminiInsights } from '../../hooks/useGeminiInsights';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
);

export default function Dashboard() {
  const { state } = useAppState();
  const { triggerRefresh } = useRefresh();
  const [editTx, setEditTx] = useState<any | null>(null);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'transaction' | 'recurring'>('transaction');
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [realBalanceInput, setRealBalanceInput] = useState('');
  const [reconcileSaving, setReconcileSaving] = useState(false);
  const [reconcileError, setReconcileError] = useState<string | null>(null);

  // Load savings goal from localStorage, defaulting to a standard goal
  const [savingsGoal, setSavingsGoal] = useState(() => {
    return localStorage.getItem('ai_savings_goal') || 'I want to save 2 million this month';
  });

  // Handle saving goal updates to cache
  const handleUpdateGoal = (val: string) => {
    setSavingsGoal(val);
    localStorage.setItem('ai_savings_goal', val);
  };

  const today = getTodayStr();
  const weekDays = useMemo(() => getWeekDays(), [today]);

  // Pass savingsGoal directly to the upgraded AI Insights hook
  const { aiEstimate: aiBudget, isEstimateLoading: isBudgetLoading } = useGeminiInsights({ 
    transactions: state.transactions,
    savingsGoal 
  });

  const balance = useMemo(() => calculateBalance(state.transactions, today), [state.transactions, today]);
  const dailyIncome = useMemo(() => calculateDailyIncome(state.transactions, today), [state.transactions, today]);
  const dailyExpense = useMemo(() => calculateDailyExpense(state.transactions, today), [state.transactions, today]);

  const weeklyData = useMemo(() => weekDays.map(d => {
    const str = dateToStr(d);
    if (str > today) return { income: 0, expense: 0 };
    return {
      income: calculateDailyIncome(state.transactions, str),
      expense: calculateDailyExpense(state.transactions, str),
    };
  }), [state.transactions, weekDays, today]);

  const weekIncome = weeklyData.reduce((s, d) => s + d.income, 0);
  const weekExpense = weeklyData.reduce((s, d) => s + d.expense, 0);

const upcomingPayments = useMemo(() => {
    // 1. Get the upcoming recurring subscriptions (next 7 days)
    const recurring = getUpcomingRecurring(state.recurringPayments, 7);

    if (!today) return recurring;

    // Calculate the date 7 days from now as a "YYYY-MM-DD" string
    const maxDateObj = new Date(today + 'T00:00:00');
    maxDateObj.setDate(maxDateObj.getDate() + 7);
    const sevenDaysLater = maxDateObj.toISOString().split('T')[0];

    // 2. Filter standard expenses using clean string comparisons
    const oneTimeUpcoming = state.transactions
      .filter((t) => {
        // Only show upcoming expenses (exclude incomes)
        if (t.type !== 'expense') return false; 
        
        // Match transactions starting from today up to 7 days from now
        return t.date > today && t.date <= sevenDaysLater;
      })
      .map((t) => ({
        id: t.id,
        user_id: t.user_id,
        created_at: t.created_at,
        name: t.description,              // Map description -> name
        amount: t.amount,
        category_id: t.category_id,
        context_id: t.context_id,
        next_due_date: t.date,            // Map date -> next_due_date
        is_active: true,
        is_one_time: true,
      }));

    // 3. Combine both subscriptions and one-time future payments, sorting nearest due date to the top
    return [...recurring, ...oneTimeUpcoming].sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));
  }, [state.recurringPayments, state.transactions, today]);

  const upcoming7Total = useMemo(
    () => upcomingPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [upcomingPayments]
  );
  const availableAfterUpcoming = balance - upcoming7Total;

  const lastReconciliation = useMemo(
    () => [...state.transactions]
      .filter(t => t.is_reconciliation)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null,
    [state.transactions]
  );

  const thisMonthPrefix = today.slice(0, 7);
  const prevMonthDate = new Date();
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthPrefix = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

const thisMonthExpense = state.transactions
    .filter(t => t.date <= today && t.date.startsWith(thisMonthPrefix) && t.type === 'expense' && !t.debt_partner && !t.is_reconciliation) // <-- Added !t.debt_partner
    .reduce((s, t) => s + t.amount, 0);
  const prevMonthExpense = state.transactions
    .filter(t => t.date.startsWith(prevMonthPrefix) && t.type === 'expense' && !t.debt_partner && !t.is_reconciliation) // <-- Added !t.debt_partner
    .reduce((s, t) => s + t.amount, 0);
  const momChange = prevMonthExpense > 0
    ? Math.round(((thisMonthExpense - prevMonthExpense) / prevMonthExpense) * 100)
    : 0;

const weeklyBreakdown = useMemo(() => {
    const cats: Record<string, number> = {};
    const weekStrs = weekDays.map(dateToStr);
    state.transactions
      .filter(t => t.date <= today && weekStrs.includes(t.date) && t.type === 'expense' && !t.debt_partner && !t.is_reconciliation) // <-- Added !t.debt_partner
      .forEach(t => { cats[t.category_id] = (cats[t.category_id] || 0) + t.amount; });
    const max = Math.max(1, ...Object.values(cats));
    return Object.entries(cats)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([catId, amount]) => ({
        label: state.categories.find(c => c.id === catId)?.name ?? 'Unknown',
        value: amount,
        pct: (amount / max) * 100,
      }));
  }, [state.transactions, state.categories, weekDays, today]);

  const getCategoryIcon = (id: string) => {
    const cat = state.categories.find(c => c.id === id);
    return cat ? getIcon(cat.icon_name) : getIcon('tag');
  };

  const todayDate = new Date();
  const dayName = todayDate.toLocaleDateString('en-US', { weekday: 'long' });
  const dateLabel = todayDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

// Helper to open standard transaction modal
  const openEditTx = (t: Transaction) => { 
    setEditTx(t); 
    setModalMode('transaction'); 
    setTxModalOpen(true); 
  };

  // Helper to open dedicated subscription modal
  const openEditRecurring = (r: any) => { 
    setEditTx(r); 
    setModalMode('recurring'); 
    setTxModalOpen(true); 
  };

  // Helper to convert calendar dates into friendly relative strings (Today, Yesterday)
  const getRelativeDateLabel = (dateStr: string) => {
    if (dateStr === today) return "Today";
    
    // Split the "YYYY-MM-DD" today string safely to avoid any timezone/UTC conversion offsets
    const parts = today.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1; // Months are 0-indexed in JS Dates
    const day = parseInt(parts[2], 10);
    
    // Safely calculate yesterday's date locally
    const yesterdayDate = new Date(year, month, day - 1);
    
    // Manually format back to YYYY-MM-DD using local methods to avoid ISO UTC shifts
    const yYear = yesterdayDate.getFullYear();
    const yMonth = String(yesterdayDate.getMonth() + 1).padStart(2, '0');
    const yDay = String(yesterdayDate.getDate()).padStart(2, '0');
    const yesterdayStr = `${yYear}-${yMonth}-${yDay}`;
    
    if (dateStr === yesterdayStr) return "Yesterday";
    return formatDate(dateStr); // Fallback to standard formatted date
  };

  const parsedRealBalance = Number(realBalanceInput.replace(/[,\s₫đ]/gi, ''));
  const reconciliationDifference = Number.isFinite(parsedRealBalance) ? parsedRealBalance - balance : 0;

  const handleReconcile = async () => {
    if (!Number.isFinite(parsedRealBalance) || parsedRealBalance < 0) {
      setReconcileError('Enter a valid current balance.');
      return;
    }

    if (Math.abs(reconciliationDifference) < 1) {
      setReconcileError('Your recorded balance already matches.');
      return;
    }

    setReconcileSaving(true);
    setReconcileError(null);

    try {
      const { error } = await supabase.from('parsed_transactions').insert({
        amount: Math.abs(reconciliationDifference),
        type: reconciliationDifference > 0 ? 'Income' : 'Expense',
        category: reconciliationDifference > 0 ? 'Bonus' : 'Savings',
        context: 'Personal',
        description: 'Balance reconciliation',
        date: today,
        is_coming: false,
        is_reconciliation: true,
        reconciliation_target_balance: parsedRealBalance,
      });

      if (error) throw error;

      triggerRefresh();
      setReconcileOpen(false);
      setRealBalanceInput('');
    } catch (err) {
      console.error('Balance reconciliation failed:', err);
      setReconcileError('Could not save reconciliation.');
    } finally {
      setReconcileSaving(false);
    }
  };

  const recentTxs = useMemo(() =>
    state.transactions
      // Strictly exclude future-dated transactions from the historical lists
      .filter(t => t.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
      .slice(0, 5),
    [state.transactions, today]
  );

return (
    <div className="flex flex-col md:grid md:grid-cols-2 gap-4 pb-16 pt-1 md:max-w-6xl md:mx-auto md:w-full md:pb-24">
      {/* Header */}
      <div className="pb-1">
        <h1 className="text-[34px] font-bold tracking-tight text-[#FFFFFF] leading-tight">{dayName}</h1>
        <p className="text-[14px] text-[#8B8B8B] mt-[2px]">{dateLabel}</p>
      </div>

      {/* 1. Current Balance */}
      <div className="rounded-[21px] bg-[#232323] p-[18px] flex flex-col gap-4">
        <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#8B8B8B] uppercase">Current Balance</span>
        <div className="text-[32px] font-bold text-[#FFFFFF] tracking-tight leading-none">
          {formatCurrency(balance)}
        </div>
        <div className="flex gap-2 flex-wrap">
          <div className="flex items-center gap-[6px] rounded-[10px] bg-[#D3F5E4] px-3 py-[7px]">
            <span className="text-[9.5px] font-semibold text-[#1a1a1a] tracking-[0.9px] uppercase">Daily Income</span>
            <span className="text-[12.5px] font-bold text-[#1a1a1a]">{formatCurrencyShort(dailyIncome)}</span>
          </div>
          <div className="flex items-center gap-[6px] rounded-[10px] bg-[#B2A8D6] px-3 py-[7px]">
            <span className="text-[9.5px] font-semibold text-[#1a1a1a] tracking-[0.9px] uppercase">Daily Expense</span>
            <span className="text-[12.5px] font-bold text-[#1a1a1a]">{formatCurrencyShort(dailyExpense)}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-[10px] border border-[#333333] px-3 py-2">
            <div className="text-[9px] font-semibold uppercase tracking-[0.8px] text-[#666666]">Upcoming 7d</div>
            <div className="mt-0.5 text-[12.5px] font-bold text-[#B2A8D6]">-{formatCurrencyShort(upcoming7Total)}</div>
          </div>
          <div className="rounded-[10px] border border-[#333333] px-3 py-2">
            <div className="text-[9px] font-semibold uppercase tracking-[0.8px] text-[#666666]">After upcoming</div>
            <div className={`mt-0.5 text-[12.5px] font-bold ${availableAfterUpcoming >= 0 ? 'text-[#CFF4D2]' : 'text-[#FF613D]'}`}>
              {formatCurrencyShort(availableAfterUpcoming)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setRealBalanceInput(String(Math.round(balance)));
              setReconcileError(null);
              setReconcileOpen(true);
            }}
            className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.8px] text-[#8B8B8B] hover:text-white transition-colors"
          >
            <RefreshCw size={11} />
            Reconcile balance
          </button>
          {lastReconciliation && (
            <span className="text-right text-[9.5px] text-[#666666]">
              Last: {formatDate(lastReconciliation.date)}
              {lastReconciliation.reconciliation_target_balance != null
                ? ` · ${formatCurrencyShort(lastReconciliation.reconciliation_target_balance)}`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* 2. Upcoming Payments */}
      <div className="rounded-[21px] bg-[#FF613D] p-[18px]">
        <div className="flex items-center justify-between mb-[8px]">
          <div className="flex items-center gap-[7px]">
            <Calendar size={13} className="text-[#1a1a1a]" />
            <span className="text-[10.5px] font-semibold tracking-[1.05px] text-[#1a1a1a] uppercase">Upcoming Payments</span>
          </div>
          <span className="text-[11px] text-[#1a1a1a]/70 font-medium">Next 7 days</span>
        </div>
        {upcomingPayments.length > 0 ? (
          <>
            <div className="flex flex-col gap-0">
              {upcomingPayments.map((r, i) => {
                const daysLeft = Math.ceil(
                  (new Date(r.next_due_date + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86400000
                );
                return (
                  <button
                    key={r.id}
                    onClick={() => {
                      if (r.is_one_time) {
                        openEditTx({
                          id: `upcoming-${r.id}`, user_id: r.user_id, created_at: r.created_at,
                          date: r.next_due_date, type: 'expense', amount: r.amount, description: r.name,
                          category_id: r.category_id, context_id: r.context_id, is_recurring: false,
                        } as any);
                      } else {
                        // Open the dedicated subscription editor modal
                        openEditRecurring(r);
                      }
                    }}
                    className={`flex w-full items-center justify-between py-3 text-left hover:opacity-75 transition-opacity ${
                      i !== 0 ? 'border-t border-[#000000]' : ''
                    }`}
                  >
                    <div>
                      <div className="text-[13px] font-semibold text-[#1a1a1a]">{r.name}</div>
                      <div className="text-[11px] text-[#1a1a1a]/70 mt-[1px]">
                        {formatDate(r.next_due_date)} · {daysLeft <= 0 ? 'Today' : `${daysLeft}d`}
                      </div>
                    </div>
                    <span className="text-[15px] font-bold text-[#1a1a1a]">{formatCurrencyShort(r.amount)}</span>
                  </button>
                );
              })}
            </div>
            <div className="border-t border-[#000000] mt-1 pt-[10px] flex items-center justify-between">
              <span className="text-[10.5px] font-bold tracking-[1px] text-[#1a1a1a] uppercase">
                {upcomingPayments.length} Total
              </span>
              <span className="text-[12px] font-semibold text-[#1a1a1a]">
                {formatCurrencyShort(upcomingPayments.reduce((s, r) => s + r.amount, 0))}
              </span>
            </div>
          </>
        ) : (
          <div className="text-[13px] text-[#1a1a1a]/70 py-1">No upcoming payments in the next 7 days</div>
        )}
      </div>

      {/* 3. Weekly Snapshot */}
      <div className="rounded-[21px] p-[18px]" style={{ backgroundColor: '#2A2A2A' }}>
        <div className="flex items-center justify-between mb-4">
          <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#8B8B8B] uppercase">Weekly Snapshot</span>
          <svg width="16" height="12" viewBox="0 0 16 12" fill="none">
            <path d="M1 10L5 6L8 8L12 3L15 5" stroke="#8B8B8B" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <div className="grid grid-cols-2 gap-4 mb-5">
          <div>
            <div className="text-[10px] font-semibold tracking-[1px] uppercase mb-[5px]" style={{ color: '#8B8B8B' }}>Earned</div>
            <div className="text-[20px] font-bold tracking-tight leading-none" style={{ color: '#CFF4D2' }}>{formatCurrencyShort(weekIncome)}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold tracking-[1px] uppercase mb-[5px]" style={{ color: '#8B8B8B' }}>Spent</div>
            <div className="text-[20px] font-bold tracking-tight leading-none" style={{ color: '#AEB4D4' }}>{formatCurrencyShort(weekExpense)}</div>
          </div>
        </div>
        {/* Layered progress bar */}
        {(() => {
          const total = weekIncome + weekExpense;
          const earnedPct = total > 0 ? Math.min((weekIncome / total) * 100, 100) : 0;
          const capped = earnedPct >= 100;
          return (
            <div className="relative flex items-center" style={{ height: 10 }}>
              {/* Thin background track */}
              <div className="absolute inset-x-0" style={{ height: 2, backgroundColor: '#AEB4D4', borderRadius: 9999 }} />
              {/* Thick foreground indicator */}
              <div
                className="absolute left-0"
                style={{
                  height: 10,
                  width: `${earnedPct}%`,
                  backgroundColor: '#D3F5E4',
                  borderRadius: 9999,
                  top: '50%',
                  transform: 'translateY(-50%)',
                }}
              />
              {/* Cap warning */}
              {capped && (
                <div className="absolute right-0 top-1/2 -translate-y-1/2">
                  <AlertTriangle size={11} style={{ color: '#CFF4D2' }} />
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* 4. Weekly Breakdown — mint */}
      <div className="rounded-[21px] bg-[#D3F5E4] p-[18px] pt-[10px]">
        <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#1a1a1a]/60 uppercase">Weekly Breakdown</span>
        <div className="flex flex-col pt-[5px] gap-[12px] mt-2.5"> {/* Squeezed top margin to mt-2.5 */}
          {weeklyBreakdown.length > 0 ? weeklyBreakdown.map((c, i) => (
            <div key={i} className="flex items-center gap-3">
              {/* Sized up category label width to w-[95px] to prevent any text truncation */}
              <span className="text-[13.5px] font-semibold text-[#1a1a1a] w-[95px] shrink-0 truncate">{c.label}</span>
              
              {/* Replaced standard grey track with a 2px solid black line, and active progress to a thicker 3px line */}
              <div className="flex-1 h-[2px] bg-black relative overflow-visible rounded-full"> 
                <div className="absolute top-1/2 left-0 h-[6px] bg-black rounded-full -translate-y-1/2" style={{ width: `${c.pct}%` }} />
              </div>
              
              <span className="text-[12px] font-bold text-[#1a1a1a] shrink-0 w-10 text-right">{formatCurrencyShort(c.value)}</span>
            </div>
          )) : (
            <div className="text-[13px] text-[#1a1a1a]/50 py-1 text-center">No spending this week</div>
          )}
        </div>
      </div>

      {/* 6. Pace & Budget Spent (Centralized AI Savings Goal & Budget Optimizer) — yellow */}
      <div className="rounded-[21px] p-[18px] pb-[14px]" style={{ backgroundColor: '#E4C334' }}>
        {(() => {
          // Use the AI-calculated budget limit. If loading, default to a safe 6M fallback
          const MONTHLY_BUDGET = aiBudget && isFinite(aiBudget) && aiBudget > 0 ? aiBudget : 6000000;
          
          const budgetSpentPct = Math.min(100, Math.round((thisMonthExpense / MONTHLY_BUDGET) * 100));
          
          // ── 1. DYNAMIC MATH PARSER FOR YOUR SAVINGS GOAL (Moved to the top) ──
          const goalAmountMatch = savingsGoal.match(/save\s+(\d+(?:\.\d+)?)\s*(m|million)?/i);
          const goalMonthsMatch = savingsGoal.match(/in\s+(\d+)\s*month/i);
          
          let goalAmount = 2000000; // Default 2M
          if (goalAmountMatch) {
            const num = parseFloat(goalAmountMatch[1]);
            const unit = goalAmountMatch[2]?.toLowerCase();
            goalAmount = num * (unit ? 1000000 : 1);
          }
          
          let goalMonths = 1; // Default 1 month
          if (goalMonthsMatch) {
            goalMonths = parseInt(goalMonthsMatch[1]) || 1;
          }
          
          const monthlyTarget = goalAmount / goalMonths;

          // ── 2. CALCULATIONS DEPENDENT ON THE PARSER ──
          // Calculate average monthly income from historical transactions to find your buffer
          const incomeByMonth: Record<string, number> = {};
          state.transactions
            .filter(t => t.type === 'income' && !t.debt_partner && !t.is_reconciliation && t.date <= today)
            .forEach(t => {
              const month = t.date.slice(0, 7);
              incomeByMonth[month] = (incomeByMonth[month] || 0) + t.amount;
            });
          const monthlyIncomeValues = Object.values(incomeByMonth);
          const avgIncome = monthlyIncomeValues.length > 0
            ? monthlyIncomeValues.reduce((s, value) => s + value, 0) / monthlyIncomeValues.length
            : 11800000; // Defaults to 11.8M if no income history exists

          // Symmetrical Buffer/Deficit Calculation (Safe to use monthlyTarget now)
          const financialBuffer = avgIncome - monthlyTarget - MONTHLY_BUDGET;
          const remainingBudget = Math.max(0, MONTHLY_BUDGET - thisMonthExpense);
          
          const d = new Date(today + 'T00:00:00');
          const totalDaysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
          const daysElapsedPct = Math.min(100, Math.round((d.getDate() / totalDaysInMonth) * 100));
          
          const isOverPacing = budgetSpentPct > daysElapsedPct;

          return (
            <div className="flex flex-col">
              <div className="flex items-center justify-between">
                {/* Standard Sans-Serif label */}
                <span className="text-[11px] font-semibold uppercase tracking-wider text-black/55">Pace & Budget</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/10 text-[#1a1a1a] tracking-normal">
                  {isOverPacing ? "OVERPACING" : "ON PACE"}
                </span>
              </div>
              
              {/* Monospace for large percentage */}
              <div className="text-[44px] font-bold tracking-tight leading-none mt-1 text-black font-mono">
                {isBudgetLoading ? "..." : `${budgetSpentPct}%`}
              </div>

              {/* Standardized Sans-Serif for budget limits */}
              <div className="text-[12px] mb-3.5 font-bold text-black/70">
                {isBudgetLoading 
                  ? "Calculating AI Budget..." 
                  : `SPENT: ${thisMonthExpense.toLocaleString()}đ / LIMIT: ${Math.round(MONTHLY_BUDGET).toLocaleString()}đ`
                }
              </div>

              {/* Symmetrical progress bar (Centralized track with a vertical calendar-pace tick) */}
              <div className="relative w-full" style={{ height: 44 }}>
                {/* Background bar — Total Budget limit track (Thin, 29px tall, always 100% wide) */}
                <div
                  className="absolute"
                  style={{
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 29,
                    backgroundColor: 'rgba(0,0,0,0.07)',
                    borderRadius: 0,
                  }}
                  title="Total Budget Track"
                />
                
                {/* Foreground bar — Budget spent so far (Thick, 44px tall, 100% solid black) */}
                <div
                  className="absolute"
                  style={{
                    top: 0,
                    left: 0,
                    height: 44,
                    width: `${budgetSpentPct}%`,
                    backgroundColor: 'rgba(0,0,0,1)',
                    borderRadius: 0,
                  }}
                  title={`Budget Spent: ${budgetSpentPct}%`}
                />

                {/* Vertical Calendar Pace Tick (At daysElapsedPct position, e.g. 3%) */}
                <div
                  className="absolute top-0 w-[2px] bg-black/35"
                  style={{
                    left: `${daysElapsedPct}%`,
                    height: 44,
                  }}
                  title={`Calendar Pace: ${daysElapsedPct}% of Month`}
                />
              </div>

              {/* Monospace for exact remaining balance */}
              <div className="flex justify-between mt-2.5 text-[11px] font-bold text-black font-mono">
                <span>REMAINING: {Math.round(remainingBudget).toLocaleString()}đ</span>
                <span className="text-black/50">{daysElapsedPct}% MONTH OVER</span>
              </div>

              {/* Dynamic, Personalized AI Budget Explanation Text (Empathic & Symmetrical) */}
              <div className="mt-3.5 text-[11.5px] leading-relaxed text-black/75 font-medium border-t border-black/10 pt-3">
                {isBudgetLoading ? (
                  <span>Analyzing your data...</span>
                ) : (
                  <span>
                    To save <strong>{formatCurrencyShort(goalAmount)}</strong> in <strong>{goalMonths} months</strong> ({formatCurrencyShort(monthlyTarget)}/mo), your spending is capped at <strong>{formatCurrencyShort(MONTHLY_BUDGET)}</strong>. 
                    {financialBuffer >= 0 ? (
                      <span> This leaves you a comfortable monthly safety buffer of <strong>{formatCurrencyShort(financialBuffer)}</strong> for unexpected expenses. You are in a strong position—stay disciplined!</span>
                    ) : (
                      <span> This creates a monthly deficit of <strong>{formatCurrencyShort(Math.abs(financialBuffer))}</strong> relative to your average income. This is a highly aggressive plan—you must strictly cut non-essential expenses to meet this target.</span>
                    )}
                  </span>
                )}
              </div>

              {/* Interactive Brutalist Savings Goal Editor */}
              <div className="mt-4 pt-3 border-t border-black/15 flex flex-col gap-1.5">
                <label className="text-[9.5px] font-bold text-black/55 uppercase tracking-wider block">My Savings Goal</label>
                <input 
                  type="text"
                  value={savingsGoal}
                  onChange={(e) => handleUpdateGoal(e.target.value)}
                  placeholder="e.g. I want to save 10 million in 3 months"
                  className="w-full bg-black/10 border border-black/10 text-black text-xs py-1.5 px-3 rounded-xl focus:outline-none focus:border-black font-mono placeholder-black/35"
                />
              </div>
            </div>
          );
        })()}
      </div>

      {/* 5. Recent Transactions */}
      <div className="rounded-[21px] bg-[#232323] p-[18px] md:col-span-2">
        <div className="flex items-center justify-between mb-[18px]">
          <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#8B8B8B] uppercase">Recent Transactions</span>
          <TrendingDown size={15} className="text-[#8B8B8B]" />
        </div>
        <div className="flex flex-col">
          {recentTxs.map((t, i) => {
            const Icon = getCategoryIcon(t.category_id);
            return (
              <div key={t.id}>
                <button
                  onClick={() => openEditTx(t)}
                  className="flex w-full items-center gap-3 py-[11px] text-left hover:opacity-80 transition-opacity"
                >
                  <div className="w-[38px] h-[38px] rounded-xl bg-[#2e2e2e] flex items-center justify-center shrink-0">
                    <Icon size={15} className="text-[#8B8B8B]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-white">{t.description}</div>
                    {/* Replaced with relative date helper (Today/Yesterday) */}
                    <div className="text-[11px] text-gray-400 mt-1">{getRelativeDateLabel(t.date)}</div>
                  </div>
                  <span className={`text-[13.5px] font-bold shrink-0 ${t.type === 'income' ? 'text-[#CFF4D2]' : 'text-[#B0A3CB]'}`}>
                    {formatCurrencyShort(t.amount)}
                  </span>
                </button>
                {i < recentTxs.length - 1 && (
                  <div className="h-px w-full" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }} />
                )}
              </div>
            );
          })}
        </div>
      </div>

<Modal
        isOpen={reconcileOpen}
        onClose={() => {
          setReconcileOpen(false);
          setReconcileError(null);
        }}
        title="Reconcile Balance"
      >
        <div className="flex flex-col gap-4">
          <div>
            <div className="text-[11px] text-[#8B8B8B] mb-2">
              Recorded balance: <strong className="text-white">{formatCurrency(balance)}</strong>
            </div>
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[#8B8B8B] block mb-1.5">
              Actual balance now
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={realBalanceInput}
              onChange={e => {
                setRealBalanceInput(e.target.value);
                setReconcileError(null);
              }}
              placeholder="e.g. 8420000"
              className="w-full rounded-xl border border-[#333333] bg-[#181818] px-3 py-3 text-sm text-white focus:outline-none focus:border-[#666666]"
            />
          </div>

          {Number.isFinite(parsedRealBalance) && realBalanceInput.trim() && (
            <div className="rounded-xl bg-[#181818] p-3 text-xs">
              <div className="text-[#8B8B8B]">Difference</div>
              <div className={`mt-1 text-lg font-bold ${reconciliationDifference >= 0 ? 'text-[#CFF4D2]' : 'text-[#B2A8D6]'}`}>
                {reconciliationDifference >= 0 ? '+' : ''}{formatCurrency(reconciliationDifference)}
              </div>
              <div className="mt-1 text-[10px] leading-relaxed text-[#666666]">
                This changes Current Balance only. It is excluded from spending, income, reports, budgets, and AI insights.
              </div>
            </div>
          )}

          {reconcileError && <div className="text-[11px] text-[#FF613D]">{reconcileError}</div>}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleReconcile}
              disabled={reconcileSaving}
              className="flex-1 rounded-xl bg-[#D3F5E4] px-4 py-2.5 text-xs font-semibold uppercase text-[#1a1a1a] disabled:opacity-50"
            >
              {reconcileSaving ? 'Saving...' : 'Save adjustment'}
            </button>
            <button
              type="button"
              onClick={() => setReconcileOpen(false)}
              className="rounded-xl border border-[#333333] px-4 py-2.5 text-xs font-semibold uppercase text-[#8B8B8B]"
            >
              Cancel
            </button>
          </div>
        </div>
      </Modal>

<TransactionModal
        isOpen={txModalOpen}
        onClose={() => { setTxModalOpen(false); setEditTx(null); }}
        transaction={modalMode === 'transaction' ? editTx : null}
        recurring={modalMode === 'recurring' ? editTx : null} // Safely passes subscription details
        mode={modalMode} // Directs the modal to render the correct form
      />
    </div>
  );
}
