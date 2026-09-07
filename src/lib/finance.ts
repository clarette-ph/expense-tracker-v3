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

  return amount >= 100_000 ? amount : amount * 1_000_000;
}

function parseGoalMonths(text: string): number {
  const normalized = normalizeGoalText(text);

  const monthMatch = normalized.match(/(?:in|within|trong)\s+(\d+)\s*(?:months?|tháng|thang)/);
  if (monthMatch) return Math.max(1, Number(monthMatch[1]));

  const weekMatch = normalized.match(/(?:in|within|trong)\s+(\d+)\s*(?:weeks?|tuần|tuan)/);
  if (weekMatch) return Math.max(1, Math.ceil(Number(weekMatch[1]) / 4.345));

  return 1;
}

export function parseSavingsGoal(value: string): SavingsGoalPlan {
  const targetAmount = parseGoalAmount(value) ?? 2_000_000;
  const months = parseGoalMonths(value);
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
