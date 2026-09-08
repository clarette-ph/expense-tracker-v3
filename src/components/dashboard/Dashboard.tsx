import { useEffect, useState, useMemo } from 'react';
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
import Modal from '../shared/Modal';
import { getIcon } from '../../lib/icons';
import TransactionModal from '../transactions/TransactionModal';
import { Calendar, TrendingDown, AlertTriangle, RefreshCw } from 'lucide-react';
import { getMonthlyIncomeProfile, parseSavingsGoal } from '../../lib/finance';
import { supabase } from '../../lib/supabase';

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

  // Load instantly from local storage, then synchronize the goal with this app's Supabase project.
  const [savingsGoal, setSavingsGoal] = useState(() => {
    return localStorage.getItem('ai_savings_goal') || 'I want to save 2 million this month';
  });
  const [settingsReady, setSettingsReady] = useState(false);

  useEffect(() => {
    let active = true;

    const loadSavingsGoal = async () => {
      const localGoal = localStorage.getItem('ai_savings_goal');
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'savings_goal')
        .maybeSingle();

      if (!active) return;

      if (!error && data?.value) {
        setSavingsGoal(data.value);
        localStorage.setItem('ai_savings_goal', data.value);
      } else if (!error) {
        const initialGoal = localGoal || 'I want to save 2 million this month';
        await supabase.from('app_settings').upsert({
          key: 'savings_goal',
          value: initialGoal,
          updated_at: new Date().toISOString(),
        });
      } else {
        console.error('Could not load savings goal setting:', error.message);
      }

      if (active) setSettingsReady(true);
    };

    void loadSavingsGoal();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!settingsReady) return;

    localStorage.setItem('ai_savings_goal', savingsGoal);
    const timer = window.setTimeout(async () => {
      const { error } = await supabase.from('app_settings').upsert({
        key: 'savings_goal',
        value: savingsGoal,
        updated_at: new Date().toISOString(),
      });
      if (error) console.error('Could not save savings goal setting:', error.message);
    }, 700);

    return () => window.clearTimeout(timer);
  }, [savingsGoal, settingsReady]);

  const handleUpdateGoal = (val: string) => {
    setSavingsGoal(val);
  };

  const today = getTodayStr();
  const weekDays = useMemo(() => getWeekDays(), [today]);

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
    const recurring = getUpcomingRecurring(state.recurringPayments, 7).map(payment => ({
      ...payment,
      kind: 'recurring' as const,
    }));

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
        kind: 'one_time' as const,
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
  const thisMonthExpense = state.transactions
    .filter(
      t =>
        t.date <= today &&
        t.date.startsWith(thisMonthPrefix) &&
        t.type === 'expense' &&
        !t.debt_partner &&
        !t.is_reconciliation
    )
    .reduce((sum, transaction) => sum + transaction.amount, 0);

  const savingsPlan = useMemo(
    () => parseSavingsGoal(savingsGoal, today),
    [savingsGoal, today]
  );
  const incomeProfile = useMemo(
    () => getMonthlyIncomeProfile(state.transactions, today),
    [state.transactions, today]
  );
  const monthlySpendingLimit = Math.max(
    0,
    incomeProfile.reliableMonthlyIncome - savingsPlan.monthlyTarget
  );
  const budgetSpentPct =
    monthlySpendingLimit > 0
      ? Math.round((thisMonthExpense / monthlySpendingLimit) * 100)
      : thisMonthExpense > 0
        ? 100
        : 0;
  const budgetBarPct = Math.min(100, budgetSpentPct);
  const remainingBudget = Math.max(0, monthlySpendingLimit - thisMonthExpense);
  const budgetOverrun = Math.max(0, thisMonthExpense - monthlySpendingLimit);
  const goalIncomeGap = Math.max(
    0,
    savingsPlan.monthlyTarget - incomeProfile.reliableMonthlyIncome
  );
  const monthDate = new Date(today + 'T00:00:00');
  const totalDaysInMonth = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0
  ).getDate();
  const daysElapsedPct = Math.min(
    100,
    Math.round((monthDate.getDate() / totalDaysInMonth) * 100)
  );
  const isOverPacing = budgetSpentPct > daysElapsedPct;

const weeklyBreakdown = useMemo(() => {
    const cats: Record<string, number> = {};
    const weekStrs = weekDays.map(dateToStr);
    state.transactions
      .filter(t => t.date <= today && weekStrs.includes(t.date) && t.type === 'expense' && !t.debt_partner && !t.is_reconciliation)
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
    const parts = today.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1; // Months are 0-indexed in JS Dates
    const day = parseInt(parts[2], 10);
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
        <h1 className="text-dashboard-title font-bold tracking-tight text-ink leading-tight">{dayName}</h1>
        <p className="text-body-lg text-muted mt-[2px]">{dateLabel}</p>
      </div>

      {/* 1. Current Balance */}
      <div className="rounded-card bg-surface p-card flex flex-col gap-4">
        <span className="text-label font-normal tracking-label text-muted uppercase">Current Balance</span>
        <div className="text-balance font-bold text-ink tracking-tight leading-none">
          {formatCurrency(balance)}
        </div>
        <div className="flex gap-2 flex-wrap">
          <div className="flex items-center gap-[6px] rounded-mini bg-accent-mint px-3 py-[7px]">
            <span className="text-tiny font-semibold text-ink-dark tracking-label-tight uppercase">Daily Income</span>
            <span className="text-body font-bold text-ink-dark">{formatCurrencyShort(dailyIncome)}</span>
          </div>
          <div className="flex items-center gap-[6px] rounded-mini bg-accent-purple px-3 py-[7px]">
            <span className="text-tiny font-semibold text-ink-dark tracking-label-tight uppercase">Daily Expense</span>
            <span className="text-body font-bold text-ink-dark">{formatCurrencyShort(dailyExpense)}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-mini border border-line px-3 py-2">
            <div className="text-tiny font-semibold uppercase tracking-label-tight text-subtle">Upcoming 7d</div>
            <div className="mt-0.5 text-body font-bold text-accent-purple">-{formatCurrencyShort(upcoming7Total)}</div>
          </div>
          <div className="rounded-mini border border-line px-3 py-2">
            <div className="text-tiny font-semibold uppercase tracking-label-tight text-subtle">After upcoming</div>
            <div className={`mt-0.5 text-body font-bold ${availableAfterUpcoming >= 0 ? 'text-accent-mint-text' : 'text-accent-red'}`}>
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
            className="flex items-center gap-1.5 text-label font-semibold uppercase tracking-label-tight text-muted hover:text-ink transition-colors"
          >
            <RefreshCw size={11} />
            Reconcile balance
          </button>
          {lastReconciliation && (
            <span className="text-right text-tiny text-subtle">
              Last: {formatDate(lastReconciliation.date)}
              {lastReconciliation.reconciliation_target_balance != null
                ? ` · ${formatCurrencyShort(lastReconciliation.reconciliation_target_balance)}`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* 2. Upcoming Payments */}
      <div className="rounded-card bg-accent-red p-card">
        <div className="flex items-center justify-between mb-[8px]">
          <div className="flex items-center gap-[7px]">
            <Calendar size={13} className="text-ink-dark" />
            <span className="text-label font-semibold tracking-label text-ink-dark uppercase">Upcoming Payments</span>
          </div>
          <span className="text-meta text-ink-dark/70 font-medium">Next 7 days</span>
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
                      if (r.kind === 'one_time') {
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
                      i !== 0 ? 'border-t border-black' : ''
                    }`}
                  >
                    <div>
                      <div className="text-body font-semibold text-ink-dark">{r.name}</div>
                      <div className="text-meta text-ink-dark/70 mt-[1px]">
                        {formatDate(r.next_due_date)} · {daysLeft <= 0 ? 'Today' : `${daysLeft}d`}
                      </div>
                    </div>
                    <span className="text-value font-bold text-ink-dark">{formatCurrencyShort(r.amount)}</span>
                  </button>
                );
              })}
            </div>
            <div className="border-t border-black mt-1 pt-[10px] flex items-center justify-between">
              <span className="text-label font-bold tracking-label text-ink-dark uppercase">
                {upcomingPayments.length} Total
              </span>
              <span className="text-small font-semibold text-ink-dark">
                {formatCurrencyShort(upcomingPayments.reduce((s, r) => s + r.amount, 0))}
              </span>
            </div>
          </>
        ) : (
          <div className="text-body text-ink-dark/70 py-1">No upcoming payments in the next 7 days</div>
        )}
      </div>

      {/* 3. Weekly Snapshot */}
      <div className="rounded-card bg-surface-hover p-card">
        <div className="flex items-center justify-between mb-4">
          <span className="text-label font-normal tracking-label text-muted uppercase">Weekly Snapshot</span>
          <svg width="16" height="12" viewBox="0 0 16 12" fill="none" className="text-muted">
            <path d="M1 10L5 6L8 8L12 3L15 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <div className="grid grid-cols-2 gap-4 mb-5">
          <div>
            <div className="mb-[5px] text-label font-semibold uppercase tracking-label text-muted">Earned</div>
            <div className="text-card-value font-bold leading-none tracking-tight text-accent-mint-text">{formatCurrencyShort(weekIncome)}</div>
          </div>
          <div className="text-right">
            <div className="mb-[5px] text-label font-semibold uppercase tracking-label text-muted">Spent</div>
            <div className="text-card-value font-bold leading-none tracking-tight text-accent-lavender-gray">{formatCurrencyShort(weekExpense)}</div>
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
              <div className="absolute inset-x-0 h-0.5 rounded-full bg-accent-lavender-gray" />
              {/* Thick foreground indicator */}
              <div
                className="absolute left-0 h-2.5 rounded-full bg-accent-mint"
                style={{
                  width: `${earnedPct}%`,
                  top: '50%',
                  transform: 'translateY(-50%)',
                }}
              />
              {/* Cap warning */}
              {capped && (
                <div className="absolute right-0 top-1/2 -translate-y-1/2">
                  <AlertTriangle size={11} className="text-accent-mint-text" />
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* 4. Weekly Breakdown — mint */}
      <div className="rounded-card bg-accent-mint p-card pt-[10px]">
        <span className="text-label font-normal tracking-label text-ink-dark/60 uppercase">Weekly Breakdown</span>
        <div className="flex flex-col pt-[5px] gap-[12px] mt-2.5">
          {weeklyBreakdown.length > 0 ? weeklyBreakdown.map((c, i) => (
            <div key={i} className="flex items-center gap-3">
             
              <span className="text-body-lg font-semibold text-ink-dark w-[95px] shrink-0 truncate">{c.label}</span>
              <div className="flex-1 h-[2px] bg-black relative overflow-visible rounded-full"> 
                <div className="absolute top-1/2 left-0 h-[6px] bg-black rounded-full -translate-y-1/2" style={{ width: `${c.pct}%` }} />
              </div>
              
              <span className="text-small font-bold text-ink-dark shrink-0 w-10 text-right">{formatCurrencyShort(c.value)}</span>
            </div>
          )) : (
            <div className="text-body text-ink-dark/50 py-1 text-center">No spending this week</div>
          )}
        </div>
      </div>

      {/* Pace & Budget */}
      <div className="rounded-card bg-accent-yellow p-card pb-4">
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <span className="text-meta font-semibold uppercase tracking-label-tight text-black/55">
              Pace & Budget
            </span>
            <span className="rounded bg-black/10 px-1.5 py-0.5 text-label font-bold text-surface-input">
              {isOverPacing ? 'OVERPACING' : 'ON PACE'}
            </span>
          </div>

          <div className="mt-1 text-stat font-bold leading-none tracking-tight text-black font-mono">
            {budgetSpentPct}%
          </div>

          <div className="mb-3.5 text-small font-bold text-black/70">
            SPENT: {Math.round(thisMonthExpense).toLocaleString()}đ / LIMIT:{' '}
            {Math.round(monthlySpendingLimit).toLocaleString()}đ
          </div>

          <div className="relative h-11 w-full">
            <div className="absolute inset-x-0 top-0 h-[29px] bg-black/[0.07]" />
            <div
              className="absolute left-0 top-0 h-11 bg-black"
              style={{ width: `${budgetBarPct}%` }}
              title={`Budget spent: ${budgetSpentPct}%`}
            />
            <div
              className="absolute top-0 h-11 w-0.5 bg-black/35"
              style={{ left: `${daysElapsedPct}%` }}
              title={`Calendar pace: ${daysElapsedPct}% of month`}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-meta font-bold text-black font-mono">
            <span>
              {budgetOverrun > 0
                ? `OVER BUDGET: ${Math.round(budgetOverrun).toLocaleString()}đ`
                : `REMAINING: ${Math.round(remainingBudget).toLocaleString()}đ`}
            </span>
            <span className="text-black/50">{daysElapsedPct}% MONTH OVER</span>
          </div>

          <div className="mt-3.5 border-t border-black/10 pt-3 text-meta font-medium leading-relaxed text-black/75">
            <span>
              Goal: save <strong>{formatCurrencyShort(savingsPlan.targetAmount)}</strong>
              {savingsPlan.months > 1 ? (
                <> in <strong>{savingsPlan.months} months</strong></>
              ) : (
                <> this month</>
              )}
              {' '}({formatCurrencyShort(savingsPlan.monthlyTarget)}/mo).
            </span>
            {goalIncomeGap > 0 ? (
              <span>
                {' '}That target is <strong>{formatCurrencyShort(goalIncomeGap)}</strong> above the
                income baseline before any spending, so extra income or a longer timeframe is needed.
              </span>
            ) : incomeProfile.source === 'salary' ? (
              <span>
                {' '}Your limit uses average logged salary of{' '}
                <strong>{formatCurrencyShort(incomeProfile.reliableMonthlyIncome)}</strong>;
                variable income is treated as extra savings capacity.
              </span>
            ) : incomeProfile.source === 'all-income' ? (
              <span>
                {' '}No Salary-category history was found, so this limit uses average logged monthly
                income of <strong>{formatCurrencyShort(incomeProfile.reliableMonthlyIncome)}</strong>.
              </span>
            ) : (
              <span>
                {' '}No income history was found yet, so this temporarily uses a{' '}
                <strong>{formatCurrencyShort(incomeProfile.reliableMonthlyIncome)}</strong> monthly
                baseline.
              </span>
            )}
          </div>

          {incomeProfile.unstableMonthlyAverage > 0 && (
            <div className="mt-2 text-tiny font-medium text-black/55">
              Variable income averages {formatCurrencyShort(incomeProfile.unstableMonthlyAverage)}/mo
              and is treated as extra savings capacity.
            </div>
          )}

          <div className="mt-4 flex flex-col gap-1.5 border-t border-black/15 pt-3">
            <label className="text-tiny font-bold uppercase tracking-label-tight text-black/55">
              My Savings Goal
            </label>
            <input
              type="text"
              value={savingsGoal}
              onChange={e => handleUpdateGoal(e.target.value)}
              placeholder="e.g. save 10m in 3 months"
              className="w-full rounded-control border border-black/10 bg-black/10 px-3 py-2 text-small text-black font-mono placeholder-black/35 focus:border-black focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 5. Recent Transactions */}
      <div className="rounded-card bg-surface p-card md:col-span-2">
        <div className="flex items-center justify-between mb-[18px]">
          <span className="text-label font-normal tracking-label text-muted uppercase">Recent Transactions</span>
          <TrendingDown size={15} className="text-muted" />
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
                  <div className="w-[38px] h-[38px] rounded-xl bg-surface-soft flex items-center justify-center shrink-0">
                    <Icon size={15} className="text-muted" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-body-lg font-semibold text-ink">{t.description}</div>
                    <div className="text-meta text-muted mt-1">{getRelativeDateLabel(t.date)}</div>
                  </div>
                  <span className={`text-body-lg font-bold shrink-0 ${t.type === 'income' ? 'text-accent-mint-text' : 'text-accent-purple-text'}`}>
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
            <div className="text-meta text-muted mb-2">
              Recorded balance: <strong className="text-ink">{formatCurrency(balance)}</strong>
            </div>
            <label className="text-label font-semibold uppercase tracking-wider text-muted block mb-1.5">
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
              className="w-full rounded-xl border border-line bg-canvas px-3 py-3 text-body-lg text-ink focus:outline-none focus:border-subtle"
            />
          </div>

          {Number.isFinite(parsedRealBalance) && realBalanceInput.trim() && (
            <div className="rounded-xl bg-canvas p-3 text-small">
              <div className="text-muted">Difference</div>
              <div className={`mt-1 text-large font-bold ${reconciliationDifference >= 0 ? 'text-accent-mint-text' : 'text-accent-purple'}`}>
                {reconciliationDifference >= 0 ? '+' : ''}{formatCurrency(reconciliationDifference)}
              </div>
              <div className="mt-1 text-label leading-relaxed text-subtle">
                This changes Current Balance only. It is excluded from spending, income, reports, budgets, and AI insights.
              </div>
            </div>
          )}

          {reconcileError && <div className="text-meta text-accent-red">{reconcileError}</div>}

          <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
            <button
              type="button"
              onClick={handleReconcile}
              disabled={reconcileSaving}
              className="flex-1 rounded-xl bg-accent-mint px-4 py-2.5 text-small font-semibold uppercase text-ink-dark disabled:opacity-50"
            >
              {reconcileSaving ? 'Saving...' : 'Save adjustment'}
            </button>
            <button
              type="button"
              onClick={() => setReconcileOpen(false)}
              className="rounded-xl border border-line px-4 py-2.5 text-small font-semibold uppercase text-muted"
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
        recurring={modalMode === 'recurring' ? editTx : null}
        mode={modalMode} // Directs the modal to render the correct form
      />
    </div>
  );
}
