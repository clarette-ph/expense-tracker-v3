import { Transaction, RecurringPayment, Debt } from '../types';

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount) + ' đ';
}

export function formatCurrencyShort(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1000000) return sign + (abs / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (abs >= 1000) return sign + (abs / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return sign + abs.toLocaleString();
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('vi-VN', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateFull(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('vi-VN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDayHeader(dateStr: string): string {
  const today = getTodayStr();
  const yesterday = getYesterdayStr();
  const d = new Date(dateStr + 'T00:00:00');
  const datePart = d.toLocaleDateString('vi-VN', { day: 'numeric', month: 'long' });
  if (dateStr === today) return `Today, ${datePart}`;
  if (dateStr === yesterday) return `Yesterday, ${datePart}`;
  return d.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function getTodayStr(): string {
  // Manually shift the UTC clock by 7 hours to lock it to Vietnam local time (UTC+7)
  const d = new Date();
  const localDate = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return localDate.toISOString().split('T')[0];
}

export function getYesterdayStr(): string {
  return addDays(getTodayStr(), -1);
}

export function getStartOfWeek(date: Date = new Date()): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day;
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Calculates the 7 days of the current week starting on MONDAY and ending on SUNDAY
export function getWeekDays(): Date[] {
  const [year, month, dayOfMonth] = getTodayStr().split('-').map(Number);
  const today = new Date(year, month - 1, dayOfMonth);
  const day = today.getDay(); // 0 (Sunday) to 6 (Saturday)
  const dayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(year, month - 1, dayOfMonth + dayOffset);

  const days: Date[] = [];
  for (let i = 0; i < 7; i++) {
    days.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  }
  return days;
}

export function dateToStr(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return dateToStr(d);
}

export function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00').getTime();
  const db = new Date(b + 'T00:00:00').getTime();
  return Math.round((db - da) / (1000 * 60 * 60 * 24));
}

export function getTransactionCashFlow(t: Transaction): number {
  const amount = Math.abs(t.amount);

  // Backward compatibility for the old "negative debt settlement" workaround.
  if (t.debt_partner && t.amount < 0) {
    const desc = (t.description || '').toLowerCase();
    if (
      desc.includes('repayment received') ||
      desc.includes('repayment from') ||
      desc.includes('paid me back') ||
      desc.includes('received from')
    ) {
      return amount;
    }
    return -amount;
  }

  // New debt rows use ordinary cash-flow semantics:
  // Income = cash in, Expense = cash out. Reports exclude debt_partner rows separately.
  return t.type === 'income' ? amount : -amount;
}

export function calculateBalance(transactions: Transaction[], asOfDate: string = getTodayStr()): number {
  return transactions
    .filter(t => t.date <= asOfDate)
    .reduce((sum, t) => sum + getTransactionCashFlow(t), 0);
}

export function calculateDailyIncome(transactions: Transaction[], dateStr: string): number {
  return transactions
    .filter(t => t.date === dateStr && t.type === 'income' && !t.debt_partner && !t.is_reconciliation)
    .reduce((sum, t) => sum + t.amount, 0);
}

export function calculateDailyExpense(transactions: Transaction[], dateStr: string): number {
  return transactions
    .filter(t => t.date === dateStr && t.type === 'expense' && !t.debt_partner && !t.is_reconciliation)
    .reduce((sum, t) => sum + t.amount, 0);
}

export function getUpcomingRecurring(recurring: RecurringPayment[], days: number = 7): RecurringPayment[] {
  const today = getTodayStr();
  const future = addDays(today, days);
  return recurring
    .filter(r => r.is_active && r.next_due_date >= today && r.next_due_date <= future)
    .sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));
}

export function advanceRecurringDate(
  dateStr: string,
  intervalType: RecurringPayment['interval_type'],
  intervalDays?: number
): string {
  if (intervalType === 'daily') return addDays(dateStr, 1);
  if (intervalType === 'weekly') return addDays(dateStr, 7);
  if (intervalType === 'biweekly') return addDays(dateStr, 14);
  if (intervalType === 'custom' && intervalDays) return addDays(dateStr, intervalDays);

  const [year, month, day] = dateStr.split('-').map(Number);

  if (intervalType === 'monthly') {
    const targetMonthIndex = month; // current month is 1-based, so this is +1 in zero-based form
    const targetYear = year + Math.floor(targetMonthIndex / 12);
    const targetMonthZero = targetMonthIndex % 12;
    const lastDay = new Date(Date.UTC(targetYear, targetMonthZero + 1, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDay);
    return `${targetYear}-${String(targetMonthZero + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  if (intervalType === 'yearly') {
    const targetYear = year + 1;
    const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDay);
    return `${targetYear}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  return dateStr;
}

export function computeNextDueDate(startDate: string, intervalType: RecurringPayment['interval_type'], intervalDays?: number): string {
  const today = getTodayStr();
  let next = startDate;
  let guard = 0;

  while (next < today && guard < 1000) {
    const advanced = advanceRecurringDate(next, intervalType, intervalDays);
    if (advanced === next) break;
    next = advanced;
    guard += 1;
  }
  return next;
}

export function getUnsettledOwedToMe(debts: Debt[]): number {
  return debts
    .filter(d => d.direction === 'owed_to_me' && !d.is_settled)
    .reduce((sum, d) => sum + d.amount, 0);
}

export function getUnsettledIOwe(debts: Debt[]): number {
  return debts
    .filter(d => d.direction === 'i_owe' && !d.is_settled)
    .reduce((sum, d) => sum + d.amount, 0);
}

// Strict palette
export const CARD_COLORS = {
  yellow: '#FCE34D',
  olive: '#8E8101',
  tomato: '#FE5934',
  lavender: '#978DAC',
  blueGray: '#D3DFD4',
  darkGray: '#333333',
  dimGray: '#666666',
  mintGreen: '#D3F5E4',
  mutedMustard: '#D4B840',
} as const;

export function getCardColor(index: number): string {
  const colors = [
    CARD_COLORS.mintGreen,
    CARD_COLORS.lavender,
    CARD_COLORS.mutedMustard,
    CARD_COLORS.blueGray,
  ];
  return colors[index % colors.length];
}

export function getCardColorBg(index: number): string {
  const colors = [
    'bg-[#D3F5E4]',
    'bg-[#978DAC]',
    'bg-[#D4B840]',
    'bg-[#D3DFD4]',
  ];
  return colors[index % colors.length];
}
