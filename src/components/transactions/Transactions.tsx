import { useState, useMemo, useRef, useEffect } from 'react';
import { useAppState, useRefresh } from '../../App';
import { Transaction, RecurringPayment } from '../../types';
import { formatCurrencyShort, getTodayStr, formatDate, addDays, advanceRecurringDate } from '../../lib/utils';
import { getIcon } from '../../lib/icons';
import TransactionModal from './TransactionModal';
import { Plus, RefreshCw, Clock, ChevronDown, Check as CheckIcon } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
);

export default function Transactions() {
  const { state } = useAppState();
  const { triggerRefresh } = useRefresh();
  const [filterType, setFilterType] = useState<'All' | 'Income' | 'Expense'>('All');
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [catDropdownOpen, setCatDropdownOpen] = useState(false);
  const catDropdownRef = useRef<HTMLDivElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'transaction' | 'recurring'>('transaction');
  const [editTransaction, setEditTransaction] = useState<Transaction | null>(null);
  const [editRecurring, setEditRecurring] = useState<RecurringPayment | null>(null);
  const [loggingRecurringId, setLoggingRecurringId] = useState<string | null>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (catDropdownRef.current && !catDropdownRef.current.contains(e.target as Node)) {
        setCatDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

    const today = getTodayStr();
  // Translates database interval keys into beautiful, natural-reading English
  const formatIntervalText = (intervalType: string, intervalDays?: number) => {
    if (intervalType === 'daily') return 'repeat every day';
    if (intervalType === 'weekly') return 'repeat every week';
    if (intervalType === 'monthly') return 'repeat every month';
    if (intervalType === 'yearly') return 'repeat every year';
    
    if (intervalType === 'custom' && intervalDays) {
      if (intervalDays % 30 === 0) {
        const months = intervalDays / 30;
        return `repeat every ${months} month${months > 1 ? 's' : ''}`;
      }
      if (intervalDays % 7 === 0) {
        const weeks = intervalDays / 7;
        return `repeat every ${weeks} week${weeks > 1 ? 's' : ''}`;
      }
      return `repeat every ${intervalDays} days`;
    }
    return 'repeat periodically';
  };

  // Calculates the true monthly cost equivalent of any subscription interval
  const getMonthlyEquivalent = (amount: number, intervalType: string, intervalDays?: number) => {
    if (intervalType === 'daily') return amount * 30;
    if (intervalType === 'weekly') return amount * (30 / 7);
    if (intervalType === 'monthly') return amount;
    if (intervalType === 'yearly') return amount / 12;
    
    if (intervalType === 'custom' && intervalDays && intervalDays > 0) {
      // e.g. (200k * 30) / 90 days = 66.6k per month
      return (amount * 30) / intervalDays;
    }
    return amount; // Default fallback
  };
  
    const filteredTransactions = useMemo(() => {
    let list = [...state.transactions];

    // Filter out future-dated transactions so they only stay in the upcoming payments block
    list = list.filter((t) => t.date <= today);

    if (filterType === 'Income') list = list.filter((t) => t.type === 'income');
    if (filterType === 'Expense') list = list.filter((t) => t.type === 'expense');
    if (selectedCategories.size > 0) list = list.filter((t) => selectedCategories.has(t.category_id));
    
    return list.sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  }, [state.transactions, filterType, selectedCategories, today]); // Added 'today' to the dependency array

  const groupedByDay = useMemo(() => {
    const groups: Record<string, Transaction[]> = {};
    filteredTransactions.forEach((t) => {
      if (!groups[t.date]) groups[t.date] = [];
      groups[t.date].push(t);
    });
    return groups;
  }, [filteredTransactions]);

  const sortedDays = useMemo(() => Object.keys(groupedByDay).sort((a, b) => b.localeCompare(a)), [groupedByDay]);

  const openAddTransaction = () => { setEditTransaction(null); setModalMode('transaction'); setModalOpen(true); };
  const openEditTransaction = (t: Transaction) => { setEditTransaction(t); setModalMode('transaction'); setModalOpen(true); };
  const openAddRecurring = () => { setEditRecurring(null); setModalMode('recurring'); setModalOpen(true); };
  const openEditRecurring = (r: RecurringPayment) => { setEditRecurring(r); setModalMode('recurring'); setModalOpen(true); };

  const getCategoryIcon = (id: string) => {
    const cat = state.categories.find((c) => c.id === id);
    return cat ? getIcon(cat.icon_name) : getIcon('tag');
  };
  const getCategoryName = (id: string) => state.categories.find((c) => c.id === id)?.name ?? 'Unknown';
  const getContextName = (id: string) => state.contexts.find((c) => c.id === id)?.name ?? 'Unknown';

  const activeRecurring = state.recurringPayments.filter((r) => r.is_active);
  const overdueRecurring = activeRecurring
    .filter(r => r.next_due_date && r.next_due_date <= today)
    .sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));

  const handleLogRecurring = async (r: RecurringPayment) => {
    if (!r.next_due_date || loggingRecurringId) return;
    setLoggingRecurringId(r.id);

    try {
      const description = `${r.name} subscription charge`;
      const alreadyExists = state.transactions.some(
        t =>
          t.date === r.next_due_date &&
          (t.recurring_id === r.id || t.description === description)
      );

      if (!alreadyExists) {
        const { error: insertError } = await supabase
          .from('parsed_transactions')
          .insert({
            amount: r.amount,
            type: 'Expense',
            category: getCategoryName(r.category_id),
            context: getContextName(r.context_id),
            description,
            date: r.next_due_date,
            recurring_id: r.id,
            is_coming: false,
          });

        if (insertError) throw insertError;
      }

      const nextDueDate = advanceRecurringDate(r.next_due_date, r.interval_type, r.interval_days);
      const { error: updateError } = await supabase
        .from('recurring_payments')
        .update({ next_due_date: nextDueDate })
        .eq('id', r.id);

      if (updateError) throw updateError;
      triggerRefresh();
    } catch (err) {
      console.error('Failed to log recurring payment:', err);
    } finally {
      setLoggingRecurringId(null);
    }
  };

  const upcoming14 = addDays(today, 14);
  const upcomingRecurring = state.recurringPayments.filter(
    (r) => r.is_active && r.next_due_date > today && r.next_due_date <= upcoming14
  );
  // Also include scheduled transactions (date > today, within 14 days), sorted nearest first
  const upcomingTxs = state.transactions
    .filter((t) => t.type === 'expense' && t.date > today && t.date <= upcoming14)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingTotal = upcomingRecurring.reduce((s, r) => s + r.amount, 0)
    + upcomingTxs.reduce((s, t) => s + t.amount, 0);
  const monthlyTotal = activeRecurring.reduce(
    (s, r) => s + getMonthlyEquivalent(r.amount, r.interval_type, r.interval_days), 
    0
  );
  
  const combinedUpcoming = useMemo(() => {
    const mappedTxs = upcomingTxs.map((t) => ({
      id: t.id,
      user_id: t.user_id,
      created_at: t.created_at,
      name: t.description,
      amount: t.amount,
      category_id: t.category_id,
      context_id: t.context_id,
      next_due_date: t.date,
      is_active: true,
      is_one_time: true, // Flag to distinguish them
    }));

    return [...upcomingRecurring, ...mappedTxs].sort((a, b) => 
      a.next_due_date.localeCompare(b.next_due_date)
    );
  }, [upcomingRecurring, upcomingTxs]);

  const filterTypes = ['All', 'Income', 'Expense'] as const;

return (
    // Standardized to max-w-6xl, removed pt-5 to prevent double-padding
    <div className="flex flex-col gap-4 pb-12 pt-1 md:pb-12 md:max-w-6xl md:mx-auto md:w-full">
      {/* Header */}
      <h1 className="pb-1 text-[26px] font-bold tracking-tight text-[#FFFFFF] leading-tight">
        Transactions
      </h1>

      {/* Filter row (Removed px-[18px] so it aligns perfectly with the card edges) */}
      <div className="mt-5 flex items-center gap-[10.5px]">
        {/* Type tabs — with smooth sliding background pill */}
        <div
          role="tablist"
          className="relative flex h-[37px] flex-1 items-center gap-0 rounded-[15px] border border-[#333333] bg-[#1e1e1e] p-[4.5px] overflow-hidden select-none"
        >
          {/* Sliding Highlight Indicator (Width is exactly 1/3 of the container) */}
          <div 
            className="absolute top-1 bottom-1 left-1 w-[calc(33.33%-2px)] bg-[#e4c334] rounded-[11px] transition-all duration-300 ease-out z-0"
            style={{
              transform: `translateX(${
                filterType === 'All' ? '0%' : filterType === 'Income' ? '100%' : '200%'
              })`,
            }}
          />

          {filterTypes.map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              // Sits above the sliding background pill, transitions text color
              className={`relative z-10 flex-1 text-xs font-semibold h-full rounded-[11px] transition-colors duration-300 ${
                filterType === type ? 'text-black font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
        {/* Multi-select category dropdown */}
        <div className="relative" ref={catDropdownRef}>
          <button
            onClick={() => setCatDropdownOpen(o => !o)}
            className={`h-[37px] rounded-[15px] border bg-[#1e1e1e] px-[13px] text-[12.2px] font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              selectedCategories.size > 0
                ? 'border-[#E4C334] text-[#E4C334]'
                : 'border-[#333333] text-[#8B8B8B] hover:text-[#FFFFFF]'
            }`}
          >
            {selectedCategories.size === 0
              ? 'All Categories'
              : `${selectedCategories.size} Selected`}
            <ChevronDown size={12} className={`transition-transform ${catDropdownOpen ? 'rotate-180' : ''}`} />
          </button>
          {catDropdownOpen && (
            <div className="absolute right-0 top-full mt-2 z-50 w-52 rounded-[15px] border border-[#333333] bg-[#1e1e1e] py-1.5 shadow-xl overflow-hidden">
              {/* Clear all */}
              {selectedCategories.size > 0 && (
                <button
                  onClick={() => setSelectedCategories(new Set())}
                  className="w-full px-4 py-2 text-left text-[11px] text-[#FF613D] hover:bg-[#2a2a2a] transition-colors"
                >
                  Clear all
                </button>
              )}
              {state.categories.map(cat => {
                const checked = selectedCategories.has(cat.id);
                return (
                  <button
                    key={cat.id}
                    onClick={() => {
                      setSelectedCategories(prev => {
                        const next = new Set(prev);
                        if (next.has(cat.id)) next.delete(cat.id);
                        else next.add(cat.id);
                        return next;
                      });
                    }}
                    className="flex w-full items-center justify-between px-4 py-[9px] text-left hover:bg-[#2a2a2a] transition-colors"
                  >
                    <span className="text-[12.5px] text-[#FFFFFF] truncate">{cat.name}</span>
                    {checked && <CheckIcon size={12} className="shrink-0 ml-2 text-[#E4C334]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {filterType !== 'Income' && (
<div className="mt-3.5 flex flex-col md:grid md:grid-cols-2 gap-4">
  {/* Subscriptions — mint green */}
    <div className="w-full rounded-[21px] bg-[#D3F5E4] p-[18px] pb-[16px]">
      <div className="flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-[14px]">
          <div className="flex items-center gap-[7px]">
            <RefreshCw size={14} className="text-[#1a1a1a]/70" />
            <span className="text-[10.5px] font-semibold tracking-[1.05px] text-[#1a1a1a] uppercase">
              Subscriptions
            </span>
          </div>
          <button
            onClick={openAddRecurring}
            aria-label="Add subscription"
            className="flex h-3.5 w-3.5 items-center justify-center text-[#1a1a1a]/70 hover:text-[#1a1a1a] transition-colors"
          >
            <Plus size={14} />
          </button>
        </div>

        {/* Items */}
            <div className="flex flex-col">
              {activeRecurring.slice(0, 5).map((r, i) => (
                <div key={r.id} className="flex flex-col">
                  <button
                    onClick={() => openEditRecurring(r)}
                    className="flex items-center justify-between py-[10px] text-left hover:opacity-70 transition-opacity"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-black block">{r.name}</span>
                      {/* Displays the formatted next billing date and the translated interval description */}
                      <span className="text-[11px] text-black/70 mt-0.5 block">
                        Next: {formatDate(r.next_due_date)} · {formatIntervalText(r.interval_type, r.interval_days)}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-black shrink-0">{formatCurrencyShort(r.amount)}</span>
                  </button>
              {i < Math.min(activeRecurring.length, 5) - 1 && (
                <div className="h-px w-full bg-black" />
              )}
            </div>
          ))}
        </div>

        {overdueRecurring.length > 0 && (
          <div className="mt-3 border-t border-black pt-3">
            <div className="text-[10px] font-bold tracking-[1px] text-black uppercase mb-2">
              Missed recurring · review before logging
            </div>
            <div className="flex flex-col gap-2">
              {overdueRecurring.slice(0, 3).map(r => (
                <div key={`overdue-${r.id}`} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-black truncate">{r.name}</div>
                    <div className="text-[10px] text-black/65">
                      Due {formatDate(r.next_due_date)} · {formatCurrencyShort(r.amount)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLogRecurring(r)}
                    disabled={loggingRecurringId !== null}
                    className="shrink-0 rounded-lg bg-black px-3 py-1.5 text-[10px] font-bold uppercase text-white disabled:opacity-40"
                  >
                    {loggingRecurringId === r.id ? 'Logging...' : 'Log'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer (Merged Divider into a Border for Perfect Spacing) */}
        <div className="mt-[2px] border-t border-black pt-[12px] flex items-center justify-between">
          <span className="text-[10.5px] font-bold tracking-[1px] text-black uppercase">
            {activeRecurring.length} Total
          </span>
          <span className="text-[12.2px] font-normal text-black">
            {formatCurrencyShort(monthlyTotal)}/Mo
          </span>
        </div>
      </div>
    </div>

{/* Upcoming — red-orange */}
        <div className="w-full rounded-[21px] bg-[#FF613D] p-[18px] pb-[16px]">
          {/* Header */}
          <div className="flex items-center justify-between mb-[14px]">
            <div className="flex items-center gap-[7px]">
              <Clock size={14} className="text-black" />
              <span className="text-[10.5px] font-semibold tracking-[1.05px] text-black uppercase">
                Upcoming
              </span>
            </div>
            <button
              onClick={openAddTransaction}
              aria-label="Add upcoming"
              className="text-black/70 hover:text-black transition-colors"
            >
              <Plus size={14} />
            </button>
          </div>

          {/* Items (Unified chronological layout with zero scrollbars and solid black dividers) */}
          <div className="flex flex-col">
            {combinedUpcoming.slice(0, 5).map((r, i) => {
              const daysLeft = Math.ceil(
                (new Date(r.next_due_date + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86400000
              );
              return (
                <div key={r.id} className="flex flex-col">
                  {/* Symmetrical divider separator */}
                  {i > 0 && <div className="h-px w-full bg-[#000]" />}
                  
                  <button
                    onClick={() => {
                      if (r.is_one_time) {
                        // Safely open standard transaction modal
                        openEditTransaction({
                          id: r.id,
                          user_id: r.user_id,
                          created_at: r.created_at,
                          date: r.next_due_date,
                          type: 'expense',
                          amount: r.amount,
                          description: r.name,
                          category_id: r.category_id,
                          context_id: r.context_id,
                        } as any);
                      } else {
                        // Safely open subscription editor modal
                        openEditRecurring(r);
                      }
                    }}
                    className="flex w-full items-center justify-between py-[10px] text-left hover:opacity-80 transition-opacity"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-black">{r.name}</div>
                      <div className="text-[11px] font-normal tracking-[0.55px] text-black/70 mt-[1px]">
                        {formatDate(r.next_due_date)} · {daysLeft <= 0 ? 'Today' : `${daysLeft}d`}
                      </div>
                    </div>
                    <span className="text-[15.8px] font-bold text-black">
                      {formatCurrencyShort(r.amount)}
                    </span>
                  </button>
                </div>
              );
            })}
            {combinedUpcoming.length === 0 && (
              <div className="text-sm text-black/70 py-[10px]">No upcoming payments</div>
            )}
          </div>

          {/* Footer (Merged Divider into a Border for Perfect Spacing) */}
          <div className="mt-[2px] border-t border-black pt-[12px] flex items-center justify-between">
            <span className="text-[10.5px] font-bold tracking-[1px] text-black uppercase">
              {upcomingRecurring.length + upcomingTxs.length} Total
            </span>
            <span className="text-[12.2px] font-normal text-black">
              {formatCurrencyShort(upcomingTotal)} to be paid in the next 14 days
            </span>
          </div>
    </div>
</div>
      )}

      {/* Transaction history groups */}
      <div className="pb-4 flex flex-col gap-[7px]">
        {sortedDays.map((date) => {
            const dayTxs = groupedByDay[date];
            const dayIncome = dayTxs.filter((t) => t.type === 'income' && !t.is_reconciliation && !t.debt_partner).reduce((s, t) => s + t.amount, 0);
            const dayExpense = dayTxs.filter((t) => t.type === 'expense' && !t.is_reconciliation && !t.debt_partner).reduce((s, t) => s + t.amount, 0);

            const d = new Date(date + 'T00:00:00');
            const todayStr = getTodayStr();
            const yDate = new Date(); yDate.setDate(yDate.getDate() - 1);
            const yStr = `${yDate.getFullYear()}-${String(yDate.getMonth() + 1).padStart(2, '0')}-${String(yDate.getDate()).padStart(2, '0')}`;

            let headerLabel: string;
            if (date === todayStr) {
              headerLabel = `TODAY, ${d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }).toUpperCase()}`;
            } else if (date === yStr) {
              headerLabel = `YESTERDAY, ${d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }).toUpperCase()}`;
            } else {
              headerLabel = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
            }

            return (
              <div key={date} className="w-full overflow-hidden rounded-[21px] bg-[#222222]">
                <section className="px-[17.5px] py-[17.5px]">
                  {/* Group header */}
                  <div className="mb-[17.5px] flex items-center justify-between gap-4">
                    <h2 className="text-[10.5px] font-normal leading-[14px] tracking-[1.05px] text-[#8B8B8B]">
                      {headerLabel}
                    </h2>
                    <div className="flex items-center gap-[3px]">
                      {dayIncome > 0 && (
                        <span className="text-[10.5px] font-normal leading-[14px] tracking-[1.05px] text-[#CFF4D2]">
                          {formatCurrencyShort(dayIncome)}
                        </span>
                      )}
                      {dayIncome > 0 && dayExpense > 0 && (
                        <span className="text-[10.5px] text-[#8B8B8B]"> </span>
                      )}
                      {dayExpense > 0 && (
                        <span className="text-[10.5px] font-normal leading-[14px] tracking-[1.05px] text-[#b0a3cb]">
                          {formatCurrencyShort(dayExpense)}
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Transactions */}
                  <div className="flex flex-col">
                    {dayTxs.map((t, i) => {
                      const Icon = getCategoryIcon(t.category_id);
                      return (
                        <div key={t.id}>
                          <button
                            onClick={() => openEditTransaction(t)}
                            className="flex w-full items-start justify-between gap-4 py-[8.75px] text-left hover:opacity-80 transition-opacity"
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-[10.5px]">
                              <div className="flex h-[38.5px] w-[38.5px] shrink-0 items-center justify-center rounded-xl bg-[#2e2e2e]">
                                <Icon size={16} className="text-[#8B8B8B]" />
                              </div>
                              <div className="min-w-0 pt-[0.1px]">
                                <p className="truncate text-[15px] font-medium leading-[22.5px] text-white">
                                  {t.description}
                                </p>
                                <p className="text-[10.5px] font-normal leading-[14px] text-[#8B8B8B]">
                                  {getCategoryName(t.category_id)} · {getContextName(t.context_id)}
                                </p>
                              </div>
                            </div>
                            <span className={`shrink-0 pt-[8.8px] text-right text-sm font-medium leading-[21px] ${
                              t.type === 'income' ? 'text-[#CFF4D2]' : 'text-[#b0a3cb]'
                            }`}>
                              {formatCurrencyShort(t.amount)}
                            </span>
                          </button>
                          {i < dayTxs.length - 1 && (
                            <div className="h-px w-full" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            );
          })}
        {sortedDays.length === 0 && (
          <div className="rounded-[21px] bg-[#222222] px-[17.5px] py-12 text-center text-sm text-[#8B8B8B]">
            No transactions found
          </div>
        )}
      </div>

      <TransactionModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        transaction={editTransaction}
        mode={modalMode}
        recurring={editRecurring}
      />
    </div>
  );
}
