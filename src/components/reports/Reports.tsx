import { useMemo, useState, useRef, useEffect } from 'react';
import { useAppState } from '../../App';
import { formatCurrency, formatCurrencyShort, getTodayStr } from '../../lib/utils';
import { getIcon } from '../../lib/icons';
import { TrendingUp, X, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useGeminiInsights } from '../../hooks/useGeminiInsights';
import { seedCategories } from '../../data/mockData';

export default function Reports() {
  const { state } = useAppState();
  const [summaryPeriod, setSummaryPeriod] = useState<'month' | 'year'>('month');
  const [chartMode, setChartMode] = useState<'spending' | 'earning'>('spending');
  
  // Independent states for the Category Proportions card (Decoupled from Calendar)
  const [propPickerOpen, setPropPickerOpen] = useState(false);
  const [propMode, setPropMode] = useState<'spending' | 'earning'>('spending');
  const [propPeriod, setPropPeriod] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`; // Defaults to current Month prefix
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const { financialHealthText, financialHealthError, isFinancialHealthLoading } = useGeminiInsights({ 
  transactions: state.transactions,
  savingsGoal: '' 
});

  // Month picker state — offset from today's month (0 = current, -1 = last month, …, -11 = 12 months ago)
  const [calOffset, setCalOffset] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  const today = new Date();
  const todayStr = getTodayStr();
  const thisYear = today.getFullYear();
  const thisMonthPrefix = todayStr.slice(0, 7);

  // Close picker on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Derive calendar month from offset
  const calDate = useMemo(() => {
    const d = new Date(today.getFullYear(), today.getMonth() + calOffset, 1);
    return d;
  }, [calOffset]);

  const calYear = calDate.getFullYear();
  const calMonth = calDate.getMonth();
  const calPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDow = new Date(calYear, calMonth, 1).getDay();
  const startOffset = (firstDow + 6) % 7;
  const monthName = calDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  // Build 13 selectable months (current + 12 past)
  const monthOptions = useMemo(() => {
    return Array.from({ length: 13 }, (_, i) => {
      const offset = -i; // 0, -1, … -12
      const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
      return {
        offset,
        label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        shortLabel: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        isCurrentMonth: offset === 0,
      };
    });
  }, []);

  // Resolves English month labels directly into YYYY-MM prefixes (100% timezone-safe)
  const getPrefixFromLabel = (label: string) => {
    const parts = label.split(' ');
    const year = parts[1];
    const monthName = parts[0].toLowerCase();
    const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const monthIdx = months.indexOf(monthName);
    const monthNum = String(monthIdx + 1).padStart(2, '0');
    return `${year}-${monthNum}`;
  };

  // Scrapes your transaction history to find only months that actually have data
  const activeMonthsInDb = useMemo(() => {
    const set = new Set<string>();
    state.transactions.forEach(t => {
      if (t.date && t.date.length >= 7) {
        set.add(t.date.slice(0, 7)); // e.g. "2026-06"
      }
    });
    return set;
  }, [state.transactions]);

  // Scrapes your transaction history to find only years that actually have data
  const activeYearsInDb = useMemo(() => {
    const set = new Set<string>();
    state.transactions.forEach(t => {
      if (t.date && t.date.length >= 4) {
        set.add(t.date.slice(0, 4)); // e.g. "2026"
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a)); // Sort newest year first
  }, [state.transactions]);

// ── Financial Summary ──────────────────────────────────────────────────────
  const summaryData = useMemo(() => {
    const prefix = summaryPeriod === 'month' ? thisMonthPrefix : `${thisYear}`;
    const income = state.transactions
      .filter(t => t.date <= todayStr && t.date.startsWith(prefix) && t.type === 'income' && !t.debt_partner && !t.is_reconciliation) // <-- Added !t.debt_partner && !t.is_reconciliation
      .reduce((s, t) => s + t.amount, 0);
    const expense = state.transactions
      .filter(t => t.date <= todayStr && t.date.startsWith(prefix) && t.type === 'expense' && !t.debt_partner && !t.is_reconciliation) // <-- Added !t.debt_partner && !t.is_reconciliation
      .reduce((s, t) => s + t.amount, 0);
    return { income, expense };
  }, [state.transactions, summaryPeriod, thisMonthPrefix, thisYear, todayStr]);
  
// Upgraded: Groups categories beyond top 4 into "Others", assigns theme colors, and filters custom months/years
  const categoryProportions = useMemo(() => {
    const typeFilter = propMode === 'spending' ? 'expense' : 'income';

    // Group and sum amounts
    const catsSum: Record<string, number> = {};
    state.transactions
      .filter(t => t.date <= todayStr && t.date.startsWith(propPeriod) && t.type.toLowerCase() === typeFilter && !t.debt_partner && !t.is_reconciliation) // Filter by custom propPeriod string
      .forEach(t => {
        catsSum[t.category_id] = (catsSum[t.category_id] || 0) + t.amount;
      });

    const rawList = Object.entries(catsSum)
      .map(([catId, amount]) => {
        const catMeta = seedCategories.find(c => c.id === catId);
        return {
          id: catId,
          name: catMeta?.name || 'Unknown',
          color: '#8B8B8B',
          amount,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    if (rawList.length === 0) return [];

    // Limit to top 4 categories, group the rest under "Others"
    let finalList = [];
    if (rawList.length > 5) {
      const topFour = rawList.slice(0, 4);
      const remaining = rawList.slice(4);
      const remainingSum = remaining.reduce((s, c) => s + c.amount, 0);
      finalList = [
        ...topFour,
        {
          id: 'cat-others',
          name: 'Others',
          color: '#555555',
          amount: remainingSum,
        }
      ];
    } else {
      finalList = rawList;
    }

    const totalSum = finalList.reduce((s, c) => s + c.amount, 0);
    const PALETTE = ['#B2A8D6', '#E4C334', '#FF613D', '#D3F5E4', '#AEB4D4', '#8E8101'];

    // Math Fix: Force the final slice to fill any remaining percentage gaps
    let cumulativePercent = 0;
    return finalList.map((p, idx) => {
      const isLast = idx === finalList.length - 1;
      const percentage = isLast 
        ? 100 - cumulativePercent 
        : Math.round((p.amount / totalSum) * 100);
      cumulativePercent += percentage;

      return {
        ...p,
        color: p.id === 'cat-others' ? '#555555' : PALETTE[idx % PALETTE.length],
        percentage,
      };
    }).filter(p => p.percentage > 0);
  }, [state.transactions, propPeriod, propMode, thisMonthPrefix, thisYear, todayStr]);

  const proportionLabels = useMemo(() => {
    let cumulativeLeft = 0;
    return categoryProportions.map((p) => {
      const left = cumulativeLeft;
      cumulativeLeft += p.percentage;
      return { ...p, left };
    });
  }, [categoryProportions]);
  
  // ── Calendar daily data for selected month ─────────────────────────────────
  const dailyData = useMemo(() => {
    const map: Record<string, { income: number; expense: number }> = {};
    state.transactions
      .filter(t => t.date <= todayStr && t.date.startsWith(calPrefix) && !t.debt_partner && !t.is_reconciliation)
      .forEach(t => {
        if (!map[t.date]) map[t.date] = { income: 0, expense: 0 };
        if (t.type === 'income') map[t.date].income += t.amount;
        else map[t.date].expense += t.amount;
      });
    return map;
  }, [state.transactions, calPrefix, todayStr]);

  // Reset selected day when month changes
  useEffect(() => { setSelectedDay(null); }, [calOffset]);

  // ── Selected day transactions ──────────────────────────────────────────────
  const selectedDayTxs = useMemo(() => {
    if (!selectedDay) return [];
    return state.transactions
      .filter(t => t.date === selectedDay)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [state.transactions, selectedDay]);

  const getCategoryIcon = (id: string) => {
    const cat = state.categories.find(c => c.id === id);
    return cat ? getIcon(cat.icon_name) : getIcon('tag');
  };
  const getCategoryName = (id: string) => state.categories.find(c => c.id === id)?.name ?? 'Unknown';
  const getContextName = (id: string) => state.contexts.find(c => c.id === id)?.name ?? 'Unknown';

  const handleDayClick = (dateStr: string) => {
    if (!dailyData[dateStr]) return;
    setSelectedDay(prev => prev === dateStr ? null : dateStr);
  };

  // ── Yearly chart ───────────────────────────────────────────────────────────
  const yearlyChart = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const m = String(i + 1).padStart(2, '0');
      const prefix = `${thisYear}-${m}`;
      const value = state.transactions
        .filter(t => t.date <= todayStr && t.date.startsWith(prefix) && !t.debt_partner && !t.is_reconciliation && t.type === (chartMode === 'spending' ? 'expense' : 'income'))
        .reduce((s, t) => s + t.amount, 0);
      return { label: String(i + 1).padStart(2, '0'), value, monthIdx: i };
    });
  }, [state.transactions, chartMode, thisYear, todayStr]);

  const maxChartVal = Math.max(1, ...yearlyChart.map(d => d.value));
  const peakEntry = yearlyChart.reduce((best, d) => d.value > best.value ? d : best, yearlyChart[0]);

  const dayHeaders = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const CHART_H = 96;

  const selectedDayLabel = selectedDay
    ? new Date(selectedDay + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    : '';

  const canGoForward = calOffset < 0;
  const canGoBack = calOffset > -12;

return (
    // Outer container (Sized to max-w-6xl)
    <div className="flex flex-col gap-4 pb-20 pt-1 md:max-w-6xl md:mx-auto md:w-full">
      {/* Header sits outside the grid, so it never causes layout offsets */}
      <h1 className="text-[26px] font-bold tracking-tight text-[#FFFFFF] leading-tight pb-1">
        Reports
      </h1>

      {/* Symmetrical 2-Column Desktop Grid Container */}
      <div className="flex flex-col gap-4 md:grid md:grid-cols-3 w-full">
        
        {/* ── LEFT COLUMN: Charts & Insights (Wider, Col-Span-2 on Desktop) ── */}
<div className="flex flex-col gap-4 md:col-span-2">
  
  {/* 1. Financial Health Card */}
  <div className="rounded-[21px] p-[18px]" style={{ backgroundColor: '#B2A8D6' }}>
    <div className="flex items-center gap-2 mb-3">
      <TrendingUp size={13} className="text-[#1a1a1a]/70" />
      <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#1a1a1a]/70 uppercase">
        Financial Health
      </span>
    </div>
    {isFinancialHealthLoading ? (
      <div className="animate-pulse">
        <div className="h-[14px] rounded-full bg-[#1a1a1a]/20 w-full mb-2" />
        <div className="h-[14px] rounded-full bg-[#1a1a1a]/20 w-3/4" />
      </div>
    ) : financialHealthError ? (
      <p className="text-[14px] font-semibold text-[#900B09] leading-[1.4]">{financialHealthError}</p>
    ) : (
      <p className="text-[15px] font-bold text-[#1a1a1a] leading-[1.4]">
        {financialHealthText ?? 'Add transactions to get insights.'}
      </p>
    )}
  </div>

  {/* Mobile-Only Financial Summary Card (Visible on mobile, hidden on desktop) */}
  <div className="rounded-[21px] bg-[#D3F5E4] p-[18px] md:hidden">
    <div className="flex items-center justify-between mb-5">
      <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#1a1a1a]/60 uppercase">
        Financial Summary
      </span>
      <div className="relative flex items-center rounded-full border border-[#1a1a1a]/20 p-[3px] select-none w-[120px] overflow-hidden h-[28px]">
        <div 
          className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] bg-[#1a1a1a] rounded-full transition-all duration-300 ease-out z-0"
          style={{
            transform: `translateX(${summaryPeriod === 'year' ? '100%' : '0%'})`,
          }}
        />
        <button
          onClick={() => setSummaryPeriod('month')}
          className={`relative z-10 flex-1 py-0.5 text-[11px] font-semibold rounded-full transition-colors duration-300 ${
            summaryPeriod === 'month' ? 'text-white font-bold' : 'text-[#1a1a1a]/60'
          }`}
        >
          Month
        </button>
        <button
          onClick={() => setSummaryPeriod('year')}
          className={`relative z-10 flex-1 py-0.5 text-[11px] font-semibold rounded-full transition-colors duration-300 ${
            summaryPeriod === 'year' ? 'text-white font-bold' : 'text-[#1a1a1a]/60'
          }`}
        >
          Year
        </button>
      </div>
    </div>
    <div className="flex flex-wrap gap-4">
      <div className="min-w-0">
        <div className="text-[11px] text-[#000000]/80 font-normal mb-[6px]">Total Spent</div>
        <div className="text-[17px] font-black text-[#1a1a1a] tracking-tight leading-none break-all">
          {formatCurrency(summaryData.expense)}
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-[11px] text-[#000000]/80 font-normal mb-[6px]">Total Earned</div>
        <div className="text-[17px] font-black text-[#1a1a1a] tracking-tight leading-none break-all">
          {formatCurrency(summaryData.income)}
        </div>
      </div>
    </div>
  </div>

  {/* 2. Category Proportions Card (Solid bg-[#232323], no border, h-[80px]) */}
          <div className="rounded-[21px] bg-[#232323] p-[18px] pb-[16px]">
            {/* Header with Independent Double Sliding Toggles */}
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#8B8B8B] uppercase">Category Proportions</span>
              
              <div className="flex items-center gap-2 flex-wrap">
                {/* Custom Month/Year Dropdown Picker (Connected to propPeriod and propPickerOpen) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setPropPickerOpen(!propPickerOpen)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1A1A1A]/40 border border-[#333333] hover:bg-[#333333] transition-colors group"
                  >
                    <span className="text-[11px] font-bold text-[#FFFFFF] uppercase font-mono">
                      {propPeriod === '2026' ? 'YEAR 2026' : propPeriod === '2025' ? 'YEAR 2025' : (() => {
                        const monthParts = propPeriod.split('-');
                        const mIdx = parseInt(monthParts[1], 10) - 1;
                        const names = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
                        return `${names[mIdx]} ${monthParts[0]}`;
                      })()}
                    </span>
                    <ChevronDown
                      size={12}
                      className={`text-[#8B8B8B] transition-transform duration-200 group-hover:text-[#FFFFFF] ${
                        propPickerOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {propPickerOpen && (
                    <div className="absolute left-0 top-full mt-2 z-50 w-56 rounded-[18px] border border-[#333333] bg-[#1a1a1a] shadow-2xl overflow-hidden">
                      <div className="px-3 pt-3 pb-1">
                        <p className="text-[10px] font-semibold text-[#555555] tracking-widest uppercase text-center">
                          Select Period
                        </p>
                      </div>
                      <div className="flex flex-col py-1 max-h-72 overflow-y-auto">
                        {activeYearsInDb.map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => { setPropPeriod(yr); setPropPickerOpen(false); }}
                            className={`flex items-center justify-between px-4 py-[10px] text-left transition-colors ${
                              propPeriod === yr ? 'bg-[#2a2a2a]' : 'hover:bg-[#222222]'
                            }`}
                          >
                            <span className={`text-xs font-medium ${propPeriod === yr ? 'text-[#FFFFFF]' : 'text-[#AAAAAA]'}`}>
                              Year {yr}
                            </span>
                            {propPeriod === yr && <div className="w-1.5 h-1.5 rounded-full bg-[#D3F5E4]" />}
                          </button>
                        ))}

                        <div className="border-t border-[#222222] my-1" />

                        {/* Monthly Options */}
                    {monthOptions
                      .map(opt => ({ ...opt, prefix: getPrefixFromLabel(opt.label) }))
                      // Only display months that actually have logged transactions in your database!
                      .filter(opt => activeMonthsInDb.has(opt.prefix) || opt.prefix === thisMonthPrefix)
                      .map(opt => {
                        const isSelected = propPeriod === opt.prefix;
                        return (
                          <button
                            key={opt.offset}
                            type="button"
                            onClick={() => { 
                              setPropPeriod(opt.prefix);
                              setPropPickerOpen(false); 
                            }}
                              className={`flex items-center justify-between px-4 py-[10px] text-left transition-colors ${
                                isSelected ? 'bg-[#2a2a2a]' : 'hover:bg-[#222222]'
                              }`}
                            >
                              <span className={`text-xs font-medium ${isSelected ? 'text-[#FFFFFF]' : 'text-[#AAAAAA]'}`}>
                                
                                {opt.label}
                              </span>
                              {isSelected && (
                                <div className="w-1.5 h-1.5 rounded-full bg-[#D3F5E4]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Toggle B: Spending / Earning */}
                <div className="relative flex items-center rounded-full border border-[#333333] p-[3px] select-none w-[150px] overflow-hidden h-[30px] bg-[#1A1A1A]/35">
                  <div 
                    className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] bg-[#333333] rounded-full transition-all duration-300 ease-out z-0"
                    style={{
                      transform: `translateX(${propMode === 'earning' ? '100%' : '0%'})`,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setPropMode('spending')}
                    className={`relative z-10 flex-1 py-0.5 text-[10px] font-bold rounded-full transition-colors duration-300 ${
                      propMode === 'spending' ? 'text-[#978DAC]' : 'text-[#8B8B8B] hover:text-[#978DAC]'
                    }`}
                  >
                    Spending
                  </button>
                  <button
                    type="button"
                    onClick={() => setPropMode('earning')}
                    className={`relative z-10 flex-1 py-0.5 text-[10px] font-bold rounded-full transition-colors duration-300 ${
                      propMode === 'earning' ? 'text-[#D3F5E4]' : 'text-[#8B8B8B] hover:text-[#D3F5E4]'
                    }`}
                  >
                    Earning
                  </button>
                </div>
              </div>
            </div>
            
            {proportionLabels.length > 0 ? (
              <div className="flex flex-col gap-4">
                {/* Horizontal Aligned Labels */}
                <div className="relative w-full h-8 mb-1">
                  {proportionLabels.map((p) => {
                    if (p.percentage < 12) return null;
                    return (
                      <div 
                        key={p.id} 
                        style={{ 
                          left: `${p.left}%`, 
                          width: `${p.percentage}%` 
                        }}
                        className="absolute bottom-0 text-left pl-1 transition-all duration-300"
                      >
                        <span className="text-[15px] font-bold text-white leading-none block">{p.percentage}%</span>
                        <span className="text-[8.5px] text-white/50 uppercase tracking-wider truncate block mt-0.5 pr-1">{p.name}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Proportional Segment Bar (Borderless, flat and long) */}
            <div className="relative w-full h-[108px] bg-[#1A1A1A] rounded-none overflow-hidden flex items-center gap-[1px] select-none">
                  {categoryProportions.map((p) => (
                    <div 
                      key={p.id}
                      style={{ 
                        width: `${p.percentage}%`,
                        backgroundColor: p.color 
                      }}
                      className="h-[calc(100%+2px)] transition-all duration-300"
                      title={`${p.name}: ${p.percentage}%`}
                    />
                  ))}
                </div>

                {/* Compact Legend Grid displaying EVERY category clearly */}
                <div className="flex flex-wrap gap-x-4 gap-y-2 mt-1 justify-start border-t border-black/10 pt-3">
                  {categoryProportions.map((p) => (
                    <div key={p.id} className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-white">{p.percentage}%</span>
                <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                {/* Appends the exact formatted amount next to the name */}
                <span className="text-[10px] font-medium text-[#8B8B8B] uppercase tracking-wider">
                  {p.name} · {formatCurrencyShort(p.amount)}
                </span>
              </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-sm text-gray-500 py-6 text-center">No transactions recorded for this period</div>
            )}
          </div>

          {/* 3. Yearly Chart Card */}
          <div className="rounded-[21px] bg-[#8E8101] p-[18px] pb-[10px]">
            <div className="mb-3">
              <div className="relative inline-flex items-center rounded-full bg-[#1a1a1a]/25 p-[3px] border border-black/15 select-none w-[170px] overflow-hidden h-[30px]">
                <div 
                  className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-3px)] bg-[#1a1a1a] rounded-full transition-all duration-300 ease-out z-0"
                  style={{
                    transform: `translateX(${chartMode === 'earning' ? '100%' : '0%'})`,
                  }}
                />
                <button
                  onClick={() => setChartMode('spending')}
                  className={`relative z-10 flex-1 py-1 text-[11px] font-semibold rounded-full transition-colors duration-300 ${
                    chartMode === 'spending' ? 'text-[#A19A15] font-bold' : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
                  }`}
                >
                  Spending
                </button>
                <button
                  onClick={() => setChartMode('earning')}
                  className={`relative z-10 flex-1 py-1 text-[11px] font-semibold rounded-full transition-colors duration-300 ${
                    chartMode === 'earning' ? 'text-[#A19A15] font-bold' : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
                  }`}
                >
                  Earning
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[#1a1a1a]/70 mb-4 leading-[1.5]">
              This is the overall {chartMode} of yours over the past 12 months of {thisYear}.
            </p>
            <div className="relative">
              {peakEntry.value > 0 && (
                <div
                  className="absolute text-[10px] font-bold text-[#1a1a1a] leading-none"
                  style={{
                    bottom: 18 + Math.round((peakEntry.value / maxChartVal) * CHART_H),
                    left: `calc(${(peakEntry.monthIdx / 12) * 100}% + 2px)`,
                  }}
                >
                  {formatCurrencyShort(peakEntry.value)}
                </div>
              )}
              <div className="flex items-end gap-[3px]" style={{ height: CHART_H }}>
                {yearlyChart.map((d, i) => {
                  const barH = d.value > 0 ? Math.max(Math.round((d.value / maxChartVal) * (CHART_H - 4)), 4) : 2;
                  return (
                    <div key={i} className="flex-1 flex flex-col justify-end">
                      <div className="w-full rounded-sm bg-[#1a1a1a]" style={{ height: barH }} />
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-[3px] mt-[6px]">
                {yearlyChart.map((d, i) => (
                  <div key={i} className="flex-1 text-center text-[9px] text-[#1a1a1a]/60 font-medium">
                    {d.label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Summaries & Calendars (Sized to col-span-1 - Financial Summary on TOP, Calendar BELOW!) */}
        <div className="flex flex-col gap-4 md:col-span-1">
          {/* 4. Financial Summary Card (Sits on top!) */}
          <div className="rounded-[21px] bg-[#D3F5E4] p-[18px] hidden md:block">
            <div className="flex items-center justify-between mb-5">
              <span className="text-[10.5px] font-normal tracking-[1.05px] text-[#1a1a1a]/60 uppercase">
                Financial Summary
              </span>
              <div className="relative flex items-center rounded-full border border-[#1a1a1a]/20 p-[3px] select-none w-[120px] overflow-hidden h-[28px]">
                <div 
                  className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] bg-[#1a1a1a] rounded-full transition-all duration-300 ease-out z-0"
                  style={{
                    transform: `translateX(${summaryPeriod === 'year' ? '100%' : '0%'})`,
                  }}
                />
                <button
                  onClick={() => setSummaryPeriod('month')}
                  className={`relative z-10 flex-1 py-0.5 text-[11px] font-semibold rounded-full transition-colors duration-300 ${
                    summaryPeriod === 'month' ? 'text-white font-bold' : 'text-[#1a1a1a]/60'
                  }`}
                >
                  Month
                </button>
                <button
                  onClick={() => setSummaryPeriod('year')}
                  className={`relative z-10 flex-1 py-0.5 text-[11px] font-semibold rounded-full transition-colors duration-300 ${
                    summaryPeriod === 'year' ? 'text-white font-bold' : 'text-[#1a1a1a]/60'
                  }`}
                >
                  Year
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <div className="min-w-0">
                <div className="text-[11px] text-[#000000]/80 font-normal mb-[6px]">Total Spent</div>
                <div className="text-[17px] font-black text-[#1a1a1a] tracking-tight leading-none break-all">
                  {formatCurrency(summaryData.expense)}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-[#000000]/80 font-normal mb-[6px]">Total Earned</div>
                <div className="text-[17px] font-black text-[#1a1a1a] tracking-tight leading-none break-all">
                  {formatCurrency(summaryData.income)}
                </div>
              </div>
            </div>
          </div>

          {/* 5. Calendar Card (Sits directly underneath Financial Summary!) */}
          <div className="rounded-[21px] bg-[#232323] p-[18px]">
            <div className="flex items-center justify-between mb-4" ref={pickerRef}>
              <button
                onClick={() => canGoBack && setCalOffset(o => o - 1)}
                disabled={!canGoBack}
                className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors ${
                  canGoBack ? 'text-[#FFFFFF] hover:bg-[#333333]' : 'text-[#444444] cursor-not-allowed'
                }`}
                aria-label="Previous month"
              >
                <ChevronLeft size={16} />
              </button>

              <div className="relative">
                <button
                  onClick={() => setPickerOpen(o => !o)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-[#333333] transition-colors group"
                >
                  <span className="text-[14px] font-bold text-[#FFFFFF]">{monthName}</span>
                  <ChevronDown
                    size={14}
                    className={`text-[#8B8B8B] transition-transform duration-200 group-hover:text-[#FFFFFF] ${
                      pickerOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {pickerOpen && (
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-50 w-56 rounded-[18px] border border-[#333333] bg-[#1a1a1a] shadow-2xl overflow-hidden">
                    <div className="px-3 pt-3 pb-1">
                      <p className="text-[10px] font-semibold text-[#555555] tracking-widest uppercase text-center">
                        Select Month
                      </p>
                    </div>
                    <div className="flex flex-col py-1 max-h-72 overflow-y-auto">
                      {monthOptions.map(opt => {
                        const isSelected = opt.offset === calOffset;
                        return (
                          <button
                            key={opt.offset}
                            onClick={() => { setCalOffset(opt.offset); setPickerOpen(false); }}
                            className={`flex items-center justify-between px-4 py-[10px] text-left transition-colors ${
                              isSelected ? 'bg-[#2a2a2a]' : 'hover:bg-[#222222]'
                            }`}
                          >
                            <span className={`text-xs font-medium ${isSelected ? 'text-[#FFFFFF]' : 'text-[#AAAAAA]'}`}>
                              {opt.label}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {opt.isCurrentMonth && (
                                <span className="text-[9px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded-full bg-[#D3F5E4] text-[#1a1a1a]">
                                  Now
                                </span>
                              )}
                              {isSelected && (
                                <div className="w-1.5 h-1.5 rounded-full bg-[#D3F5E4]" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={() => canGoForward && setCalOffset(o => o + 1)}
                disabled={!canGoForward}
                className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors ${
                  canGoForward ? 'text-[#FFFFFF] hover:bg-[#333333]' : 'text-[#444444] cursor-not-allowed'
                }`}
                aria-label="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="grid grid-cols-7 mb-1">
              {dayHeaders.map(d => (
                <div key={d} className="text-center text-[10px] font-medium text-[#8B8B8B] py-1 tracking-wider">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-1">
              {Array.from({ length: startOffset }).map((_, i) => (
                <div key={`empty-${i}`} className="aspect-square" />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
                const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const data = dailyData[dateStr];
                const hasActivity = !!data;
                const isToday = dateStr === todayStr;
                const isNegative = hasActivity && data.expense > data.income;
                const isPositive = hasActivity && data.income >= data.expense;
                const isSelected = selectedDay === dateStr;

                let circleClass = '';
                let numClass = 'text-[#FFFFFF]';

                if (isNegative) {
                  circleClass = 'bg-[#FF613D]';
                  numClass = 'text-[#1a1a1a]';
                } else if (isPositive) {
                  circleClass = 'bg-[#D3F5E4]';
                  numClass = 'text-[#1a1a1a]';
                } else if (isToday) {
                  circleClass = 'ring-2 ring-[#D3F5E4]';
                }

                if (isSelected) circleClass += ' scale-110';

                return (
                  <div key={day} className="aspect-square flex items-center justify-center">
                    <button
                      onClick={() => handleDayClick(dateStr)}
                      disabled={!hasActivity}
                      className={`w-8 h-8 flex items-center justify-center rounded-full text-[13px] font-semibold transition-all
                        ${hasActivity ? 'cursor-pointer hover:opacity-75 active:scale-95' : 'cursor-default'}
                        ${circleClass}
                      `}
                    >
                      <span className={numClass}>{day}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {selectedDay && selectedDayTxs.length > 0 && (
              <div className="mt-4 rounded-[14px] bg-[#181818] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[#333333]">
                  <span className="text-[11px] font-semibold text-[#8B8B8B] tracking-wider uppercase">
                    {selectedDayLabel}
                  </span>
                  <button
                    onClick={() => setSelectedDay(null)}
                    className="text-[#8B8B8B] hover:text-[#FFFFFF] transition-colors"
                    aria-label="Close"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="flex flex-col">
                  {selectedDayTxs.map((t, i) => {
                    const Icon = getCategoryIcon(t.category_id);
                    return (
                      <div key={t.id}>
                        <div className="flex items-center gap-3 px-4 py-3">
                          <div className="w-9 h-9 rounded-xl bg-[#2e2e2e] flex items-center justify-center shrink-0">
                            <Icon size={14} className="text-[#8B8B8B]" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold text-[#FFFFFF] truncate leading-snug">
                              {t.description}
                            </div>
                            <div className="text-[10.5px] text-[#8B8B8B] leading-snug">
                              {getCategoryName(t.category_id)} · {getContextName(t.context_id)}
                            </div>
                          </div>
                          <span className={`text-[13px] font-bold shrink-0 ${
                            t.type === 'income' ? 'text-[#CFF4D2]' : 'text-[#b0a3cb]'
                          }`}>
                            {t.type === 'income' ? '+' : '-'}{formatCurrencyShort(t.amount)}
                          </span>
                        </div>
                        {i < selectedDayTxs.length - 1 && (
                          <div className="h-px mx-4" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }} />
                        )}
                      </div>
                    );
                  })}
                  {dailyData[selectedDay] && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-[#333333]">
                      <span className="text-[10.5px] font-semibold text-[#8B8B8B] tracking-wider uppercase">Net</span>
                      <span className={`text-[13px] font-black ${
                        dailyData[selectedDay].income >= dailyData[selectedDay].expense
                          ? 'text-[#CFF4D2]'
                          : 'text-[#FF613D]'
                      }`}>
                        {dailyData[selectedDay].income >= dailyData[selectedDay].expense ? '+' : '-'}
                        {formatCurrencyShort(Math.abs(dailyData[selectedDay].income - dailyData[selectedDay].expense))}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

      </div> {/* Closes Grid Container */}
    </div>
  );
}
