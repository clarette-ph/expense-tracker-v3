import type { Transaction } from '../types';

export interface SavingsGoalPlan {
  targetAmount: number;
  months: number;
  monthlyTarget: number;
}

export interface MonthlyIncomeProfile {
  reliableMonthlyIncome: number;
  unstableMonthlyAverage: number;
  source: 'salary' | 'all-income' | 'fallback';
}

const FALLBACK_MONTHLY_INCOME = 6_000_000;

function normalizeGoalText(value: string): string {
  return value
    .toLowerCase()
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseGoalAmount(text: string): number | null {
  const normalized = normalizeGoalText(text);

  const unitMatch = normalized.match(
    /(\d+(?:\.\d+)?)\s*(million|mil|m|tr|triệu|trieu|k|thousand|nghìn|nghin)?\b/
  );
  if (!unitMatch) return null;

  const amount = Number(unitMatch[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const unit = unitMatch[2] || '';
  if (['million', 'mil', 'm', 'tr', 'triệu', 'trieu'].includes(unit)) return amount * 1_000_000;
  if (['k', 'thousand', 'nghìn', 'nghin'].includes(unit)) return amount * 1_000;

  return amount <= 100 ? amount * 1_000_000 : amount;
}

function monthsUntilDeadline(currentDate: Date, targetMonth: number, targetYear?: number): number {
  let year = targetYear ?? currentDate.getFullYear();
  if (targetYear == null && targetMonth < currentDate.getMonth()) year += 1;

  const delta = (year - currentDate.getFullYear()) * 12 + targetMonth - currentDate.getMonth();
  // Count the current month as a usable savings month.
  return Math.max(1, delta + 1);
}

function parseGoalMonths(text: string, asOfDate: string): number {
  const normalized = normalizeGoalText(text);

  const monthMatch = normalized.match(/(?:in|within|trong)\s+(\d+)\s*(?:months?|tháng|thang)/);
  if (monthMatch) return Math.max(1, Number(monthMatch[1]));

  const weekMatch = normalized.match(/(?:in|within|trong)\s+(\d+)\s*(?:weeks?|tuần|tuan)/);
  if (weekMatch) return Math.max(1, Math.ceil(Number(weekMatch[1]) / 4.345));

  if (/(?:every|per)\s+month|monthly|mỗi\s+tháng|moi\s+thang/.test(normalized)) {
    return 1;
  }

  const currentDate = new Date(`${asOfDate}T00:00:00`);
  if (Number.isNaN(currentDate.getTime())) return 1;

  const monthNames: Record<string, number> = {
    january: 0, jan: 0,
    february: 1, feb: 1,
    march: 2, mar: 2,
    april: 3, apr: 3,
    may: 4,
    june: 5, jun: 5,
    july: 6, jul: 6,
    august: 7, aug: 7,
    september: 8, sep: 8, sept: 8,
    october: 9, oct: 9,
    november: 10, nov: 10,
    december: 11, dec: 11,
  };

  const namedDeadline = normalized.match(
    /(?:by|before|until|đến|den|tới|toi)\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)(?:\s+(\d{4}))?/
  );
  if (namedDeadline) {
    return monthsUntilDeadline(
      currentDate,
      monthNames[namedDeadline[1]],
      namedDeadline[2] ? Number(namedDeadline[2]) : undefined
    );
  }

  const numericDeadline = normalized.match(
    /(?:by|before|until|đến|den|tới|toi)\s+(?:tháng|thang)?\s*(0?[1-9]|1[0-2])(?:[\/\-\s]+(\d{4}))?/
  );
  if (numericDeadline) {
    return monthsUntilDeadline(
      currentDate,
      Number(numericDeadline[1]) - 1,
      numericDeadline[2] ? Number(numericDeadline[2]) : undefined
    );
  }

  return 1;
}

export function parseSavingsGoal(value: string, asOfDate: string): SavingsGoalPlan {
  const targetAmount = parseGoalAmount(value) ?? 2_000_000;
  const months = parseGoalMonths(value, asOfDate);
  return {
    targetAmount,
    months,
    monthlyTarget: targetAmount / months,
  };
}

function averageMonthlyAmount(transactions: Transaction[]): number {
  if (transactions.length === 0) return 0;

  const monthly = new Map<string, number>();
  for (const tx of transactions) {
    const month = tx.date.slice(0, 7);
    monthly.set(month, (monthly.get(month) || 0) + tx.amount);
  }

  const values = [...monthly.values()];
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function getMonthlyIncomeProfile(
  transactions: Transaction[],
  asOfDate: string
): MonthlyIncomeProfile {
  const cleanIncome = transactions.filter(
    tx =>
      tx.type === 'income' &&
      tx.date <= asOfDate &&
      !tx.debt_partner &&
      !tx.is_reconciliation
  );

  const salary = cleanIncome.filter(tx => tx.category_id === 'cat-income-1');
  const unstable = cleanIncome.filter(tx => tx.category_id !== 'cat-income-1');

  const salaryAverage = averageMonthlyAmount(salary);
  const unstableMonthlyAverage = averageMonthlyAmount(unstable);

  if (salaryAverage > 0) {
    return {
      reliableMonthlyIncome: salaryAverage,
      unstableMonthlyAverage,
      source: 'salary',
    };
  }

  const allIncomeAverage = averageMonthlyAmount(cleanIncome);
  if (allIncomeAverage > 0) {
    return {
      reliableMonthlyIncome: allIncomeAverage,
      unstableMonthlyAverage: 0,
      source: 'all-income',
    };
  }

  return {
    reliableMonthlyIncome: FALLBACK_MONTHLY_INCOME,
    unstableMonthlyAverage: 0,
    source: 'fallback',
  };
}
