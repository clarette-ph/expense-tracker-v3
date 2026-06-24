import { RecurringPayment, Category, Context } from '../types';

const USER_ID = 'mock-user-001';

export const seedCategories: Category[] = [
  // Income categories
  { id: 'cat-income-1', name: 'Salary',          icon_name: 'briefcase',    color: '#FCE34D', is_custom: false },
  { id: 'cat-income-2', name: 'Side Hustle',      icon_name: 'zap',          color: '#FCE34D', is_custom: false },
  { id: 'cat-income-3', name: 'Affiliate',        icon_name: 'link',         color: '#FCE34D', is_custom: false },
  { id: 'cat-income-4', name: 'Partner Support',  icon_name: 'heart',        color: '#FCE34D', is_custom: false },
  { id: 'cat-income-5', name: 'Family Support',   icon_name: 'users',        color: '#FCE34D', is_custom: false },
  // Expense categories
  { id: 'cat-exp-1',  name: 'Transport',      icon_name: 'car',          color: '#FE5934', is_custom: false },
  { id: 'cat-exp-2',  name: 'Food',           icon_name: 'utensils',     color: '#FE5934', is_custom: false },
  { id: 'cat-exp-3',  name: 'Groceries',      icon_name: 'shopping_bag', color: '#FE5934', is_custom: false },
  { id: 'cat-exp-4',  name: 'Personal Care',  icon_name: 'heart',        color: '#FE5934', is_custom: false },
  { id: 'cat-exp-5',  name: 'Beauty',         icon_name: 'star',         color: '#FE5934', is_custom: false },
  { id: 'cat-exp-6',  name: 'Health',         icon_name: 'activity',     color: '#FE5934', is_custom: false },
  { id: 'cat-exp-7',  name: 'Home',           icon_name: 'home',         color: '#FE5934', is_custom: false },
  { id: 'cat-exp-8',  name: 'Pets',           icon_name: 'smile',        color: '#FE5934', is_custom: false },
  { id: 'cat-exp-9',  name: 'Leisure',        icon_name: 'film',         color: '#FE5934', is_custom: false },
  { id: 'cat-exp-10', name: 'Gadgets',        icon_name: 'smartphone',   color: '#FE5934', is_custom: false },
  { id: 'cat-exp-11', name: 'Subscriptions',  icon_name: 'repeat',       color: '#FE5934', is_custom: false },
  { id: 'cat-exp-12', name: 'Gifts',          icon_name: 'gift',         color: '#FE5934', is_custom: false },
  { id: 'cat-exp-13', name: 'Savings',        icon_name: 'piggy_bank',   color: '#FE5934', is_custom: false },
];

export const seedContexts: Context[] = [
  { id: 'ctx-1', name: 'Personal', icon_name: 'user',      color: '#D3DFD4', is_custom: false },
  { id: 'ctx-2', name: 'Partner',  icon_name: 'heart',     color: '#D3DFD4', is_custom: false },
  { id: 'ctx-3', name: 'Friends',  icon_name: 'users',     color: '#D3DFD4', is_custom: false },
  { id: 'ctx-4', name: 'Family',   icon_name: 'home',      color: '#D3DFD4', is_custom: false },
  { id: 'ctx-5', name: 'Hustle',   icon_name: 'briefcase', color: '#D3DFD4', is_custom: false },
];

export const seedRecurring: RecurringPayment[] = [
  { id: 'r-1', user_id: USER_ID, created_at: '2026-01-01T00:00:00Z', name: 'Rent',             amount: 1500000, category_id: 'cat-exp-7',  context_id: 'ctx-1', start_date: '2026-01-01', interval_type: 'monthly', next_due_date: '2026-07-01', is_active: true },
  { id: 'r-2', user_id: USER_ID, created_at: '2026-01-01T00:00:00Z', name: 'Netflix',          amount: 15000,   category_id: 'cat-exp-11', context_id: 'ctx-1', start_date: '2026-01-01', interval_type: 'monthly', next_due_date: '2026-07-01', is_active: true },
  { id: 'r-3', user_id: USER_ID, created_at: '2026-01-01T00:00:00Z', name: 'Gym',              amount: 50000,   category_id: 'cat-exp-6',  context_id: 'ctx-1', start_date: '2026-01-01', interval_type: 'monthly', next_due_date: '2026-07-01', is_active: true },
  { id: 'r-4', user_id: USER_ID, created_at: '2026-01-01T00:00:00Z', name: 'Car Insurance',    amount: 160000,  category_id: 'cat-exp-1',  context_id: 'ctx-1', start_date: '2026-01-01', interval_type: 'monthly', next_due_date: '2026-07-01', is_active: true },
  { id: 'r-5', user_id: USER_ID, created_at: '2026-01-01T00:00:00Z', name: 'Weekly Groceries', amount: 85000,   category_id: 'cat-exp-3',  context_id: 'ctx-1', start_date: '2026-01-05', interval_type: 'weekly',  next_due_date: '2026-06-26', is_active: true },
];
