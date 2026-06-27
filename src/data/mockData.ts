import { RecurringPayment, Category, Context } from '../types';

const USER_ID = 'mock-user-001';

export const seedCategories: Category[] = [
  // Income categories
  { id: 'cat-income-1', name: 'Salary',           icon_name: 'briefcase',    color: '#FCE34D', is_custom: false },
  { id: 'cat-income-2', name: 'Side Hustle',      icon_name: 'zap',          color: '#FCE34D', is_custom: false },
  { id: 'cat-income-3', name: 'Affiliate',        icon_name: 'link',         color: '#FCE34D', is_custom: false },
   { id: 'cat-income-6', name: 'Bonus',            icon_name: 'dollar-sign',  color: '#FCE34D', is_custom: false },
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
  { id: 'cat-exp-16',  name: 'Hobbies',       icon_name: 'book',         color: '#FE5934', is_custom: false },
  { id: 'cat-exp-15',  name: 'Utilities',     icon_name: 'phone',        color: '#FE5934', is_custom: false },
  { id: 'cat-exp-10', name: 'Gadgets',        icon_name: 'smartphone',   color: '#FE5934', is_custom: false },
  { id: 'cat-exp-14', name: 'Work',           icon_name:  'briefcase',    color: '#FE5934', is_custom: false },
  { id: 'cat-exp-11', name: 'Subscriptions',  icon_name: 'repeat',       color: '#FE5934', is_custom: false },
  { id: 'cat-exp-12', name: 'Gifts',          icon_name: 'gift',         color: '#FE5934', is_custom: false },
  { id: 'cat-exp-13', name: 'Savings',        icon_name: 'piggy_bank',   color: '#FE5934', is_custom: false },
];

export const seedContexts: Context[] = [
  { id: 'ctx-1', name: 'Personal', icon_name: 'user',      color: '#D3DFD4', is_custom: false },
  { id: 'ctx-2', name: 'Partner',  icon_name: 'heart',     color: '#D3DFD4', is_custom: false },
  { id: 'ctx-3', name: 'Friends',  icon_name: 'users',     color: '#D3DFD4', is_custom: false },
  { id: 'ctx-4', name: 'Family',   icon_name: 'home',      color: '#D3DFD4', is_custom: false },
  { id: 'ctx-6', name: 'Colleagues',  icon_name: 'users',     color: '#D3DFD4', is_custom: false },
  { id: 'ctx-5', name: 'Hustle',   icon_name: 'briefcase', color: '#D3DFD4', is_custom: false },
];

// Replace the entire seedRecurring block at the bottom with this:
export const seedRecurring: RecurringPayment[] = [];