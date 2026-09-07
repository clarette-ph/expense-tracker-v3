export interface Transaction {
  id: string;
  user_id: string;
  created_at: string;
  date: string;
  type: 'income' | 'expense';
  amount: number;
  description: string;
  category_id: string;
  context_id: string;
  is_recurring: boolean;
  recurring_id?: string;
  debt_partner?: string | null;
  debt_reference_id?: string | null;
  is_coming?: boolean;
  is_upcoming?: boolean;
  is_reconciliation?: boolean;
  category_manually_set?: boolean;
  context_manually_set?: boolean;
  reconciliation_target_balance?: number | null;
}

export interface RecurringPayment {
  id: string;
  user_id: string;
  created_at: string;
  name: string;
  amount: number;
  category_id: string;
  context_id: string;
  start_date: string;
  interval_type: 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'custom';
  interval_days?: number;
  duration_repeats?: number;
  next_due_date: string;
  is_active: boolean;
}

export interface Debt {
  id: string;
  user_id: string;
  created_at: string;
  person_name: string;
  amount: number;
  direction: 'owed_to_me' | 'i_owe';
  description: string;
  category_id: string;
  context_id: string;
  is_settled: boolean;
  settled_at?: string;
}

export interface Category {
  id: string;
  name: string;
  icon_name: string;
  color: string;
  is_custom: boolean;
}

export interface Context {
  id: string;
  name: string;
  icon_name: string;
  color: string;
  is_custom: boolean;
}

export interface BudgetCategory {
  category_id: string;
  is_essential: boolean;
  monthly_limit: number;
}

export type Tab = 'dashboard' | 'transactions' | 'reports' | 'debts';
