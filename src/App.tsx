import { useState, useReducer, createContext, useContext, useCallback, useEffect } from 'react';
import type { Transaction, RecurringPayment, Debt, Category, Context, Tab, BudgetCategory } from './types';
import { seedRecurring, seedCategories, seedContexts } from './data/mockData';
import Dashboard from './components/dashboard/Dashboard';
import Transactions from './components/transactions/Transactions';
import Reports from './components/reports/Reports';
import Debts from './components/debts/Debts';
import FloatingChatBar from './components/shared/FloatingChatBar';
import { supabase } from './lib/supabase';
import { LayoutDashboard, ArrowLeftRight, BarChart3, Users } from 'lucide-react';

// ── Storage key — bumped to v2 to avoid stale mock data in localStorage ────────
const STORAGE_KEY = 'finance-app-state-v2';

// ── Refresh context ────────────────────────────────────────────────────────────
interface RefreshContextType {
  refreshKey: number;
  triggerRefresh: () => void;
}

const RefreshContext = createContext<RefreshContextType | null>(null);

export function useRefresh() {
  const ctx = useContext(RefreshContext);
  if (!ctx) throw new Error('useRefresh must be used within App');
  return ctx;
}

// ── App state ──────────────────────────────────────────────────────────────────
interface AppState {
  transactions: Transaction[];
  recurringPayments: RecurringPayment[];
  debts: Debt[];
  categories: Category[];
  contexts: Context[];
  budgetCategories: BudgetCategory[];
}

const defaultState: AppState = {
  transactions: [],
  recurringPayments: seedRecurring,
  debts: [],
  categories: seedCategories,
  contexts: seedContexts,
  budgetCategories: [],
};

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        localStorage.removeItem(STORAGE_KEY);
        return defaultState;
      }

      const cached = parsed as Partial<AppState>;
      return {
        ...defaultState,
        budgetCategories: Array.isArray(cached.budgetCategories)
          ? cached.budgetCategories
          : defaultState.budgetCategories,
        // Financial records and reference data always reload from the database/seeds.
        transactions: [],
        debts: [],
        categories: seedCategories,
        contexts: seedContexts,
        recurringPayments: seedRecurring,
      };
    }
  } catch {
    // Corrupt or unavailable browser storage should never prevent the app from opening.
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage can be disabled */ }
  }
  return defaultState;
}

function saveState(state: AppState) {
  try {
    // Only persist non-Supabase state
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { transactions: _t, debts: _d, ...rest } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  } catch {
    // ignore
  }
}

// ── Map a parsed_transactions row to the app Transaction type ──────────────────
interface SupabaseRow {
  id: string;
  amount: number;
  type: string;
  category: string;
  context: string;
  description: string;
  created_at: string;
  date?: string | null;
  is_coming?: boolean | null;
  debt_partner?: string | null;
  debt_reference_id?: string | null;
  recurring_id?: string | null;
  is_reconciliation?: boolean | null;
  category_manually_set?: boolean | null;
  context_manually_set?: boolean | null;
  reconciliation_target_balance?: number | null;
}

function mapRow(row: SupabaseRow): Transaction {
  const cat = seedCategories.find(c => c.name === row.category);
  const ctx = seedContexts.find(c => c.name === row.context);
  return {
    id: row.id,
    user_id: 'user-001',
    created_at: row.created_at,
    date: row.date ?? row.created_at.slice(0, 10),
    type: row.type.toLowerCase() as 'income' | 'expense',
    amount: row.amount,
    description: row.description,
    category_id: cat?.id ?? (row.type === 'Income' ? 'cat-income-1' : 'cat-exp-1'),
    context_id: ctx?.id ?? 'ctx-1',
    is_recurring: Boolean(row.recurring_id),
    recurring_id: row.recurring_id || undefined,
    is_coming: Boolean(row.is_coming),
    is_upcoming: Boolean(row.is_coming),
    debt_partner: row.debt_partner || null,
    debt_reference_id: row.debt_reference_id || null,
    is_reconciliation: Boolean(row.is_reconciliation),
    category_manually_set: Boolean(row.category_manually_set),
    context_manually_set: Boolean(row.context_manually_set),
    reconciliation_target_balance: row.reconciliation_target_balance != null ? Number(row.reconciliation_target_balance) : null, 
  };
}

function mapRecurringRow(r: any): RecurringPayment {
  return {
    id: String(r.id),
    user_id: r.user_id ? String(r.user_id) : '',
    created_at: r.created_at || new Date().toISOString(),
    name: String(r.name),
    amount: Number(r.amount),
    category_id: String(r.category_id || ''),
    context_id: String(r.context_id || ''),
    start_date: String(r.start_date || ''),
    interval_type: (
      ['daily', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom'].includes(String(r.interval_type))
        ? String(r.interval_type)
        : 'monthly'
    ) as RecurringPayment['interval_type'],
    interval_days: r.interval_days ? Number(r.interval_days) : undefined,
    duration_repeats: r.duration_repeats ? Number(r.duration_repeats) : undefined,
    next_due_date: String(r.next_due_date || r.start_date || ''),
    is_active: Boolean(r.is_active)
  };
}

// ── Reducer ────────────────────────────────────────────────────────────────────
type AppAction =
  | { type: 'SET_TRANSACTIONS'; payload: Transaction[] }
  | { type: 'ADD_TRANSACTION'; payload: Transaction }
  | { type: 'UPDATE_TRANSACTION'; payload: Transaction }
  | { type: 'DELETE_TRANSACTION'; id: string }
  | { type: 'SET_RECURRING'; payload: RecurringPayment[] }
  | { type: 'ADD_RECURRING'; payload: RecurringPayment }
  | { type: 'UPDATE_RECURRING'; payload: RecurringPayment }
  | { type: 'DELETE_RECURRING'; id: string }
  | { type: 'SET_DEBTS'; payload: Debt[] }
  | { type: 'ADD_DEBT'; payload: Debt }
  | { type: 'UPDATE_DEBT'; payload: Debt }
  | { type: 'DELETE_DEBT'; id: string }
  | { type: 'SET_CATEGORIES'; payload: Category[] }
  | { type: 'ADD_CATEGORY'; payload: Category }
  | { type: 'UPDATE_CATEGORY'; payload: Category }
  | { type: 'DELETE_CATEGORY'; id: string }
  | { type: 'SET_CONTEXTS'; payload: Context[] }
  | { type: 'ADD_CONTEXT'; payload: Context }
  | { type: 'UPDATE_CONTEXT'; payload: Context }
  | { type: 'DELETE_CONTEXT'; id: string }
  | { type: 'SET_BUDGET'; payload: BudgetCategory[] };

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_TRANSACTIONS':
      return { ...state, transactions: action.payload };
    case 'ADD_TRANSACTION':
      return { ...state, transactions: [action.payload, ...state.transactions] };
    case 'UPDATE_TRANSACTION':
      return { ...state, transactions: state.transactions.map(t => t.id === action.payload.id ? action.payload : t) };
    case 'DELETE_TRANSACTION':
      return { ...state, transactions: state.transactions.filter(t => t.id !== action.id) };
    case 'SET_RECURRING':
      return { ...state, recurringPayments: action.payload };
    case 'ADD_RECURRING':
      return { ...state, recurringPayments: [...state.recurringPayments, action.payload] };
    case 'UPDATE_RECURRING':
      return { ...state, recurringPayments: state.recurringPayments.map(r => r.id === action.payload.id ? action.payload : r) };
    case 'DELETE_RECURRING':
      return { ...state, recurringPayments: state.recurringPayments.filter(r => r.id !== action.id) };
    case 'SET_DEBTS':
      return { ...state, debts: action.payload };
    case 'ADD_DEBT':
      return { ...state, debts: [action.payload, ...state.debts] };
    case 'UPDATE_DEBT':
      return { ...state, debts: state.debts.map(d => d.id === action.payload.id ? action.payload : d) };
    case 'DELETE_DEBT':
      return { ...state, debts: state.debts.filter(d => d.id !== action.id) };
    case 'SET_CATEGORIES':
      return { ...state, categories: action.payload };
    case 'ADD_CATEGORY':
      return { ...state, categories: [...state.categories, action.payload] };
    case 'UPDATE_CATEGORY':
      return { ...state, categories: state.categories.map(c => c.id === action.payload.id ? action.payload : c) };
    case 'DELETE_CATEGORY':
      return { ...state, categories: state.categories.filter(c => c.id !== action.id) };
    case 'SET_CONTEXTS':
      return { ...state, contexts: action.payload };
    case 'ADD_CONTEXT':
      return { ...state, contexts: [...state.contexts, action.payload] };
    case 'UPDATE_CONTEXT':
      return { ...state, contexts: state.contexts.map(c => c.id === action.payload.id ? action.payload : c) };
    case 'DELETE_CONTEXT':
      return { ...state, contexts: state.contexts.filter(c => c.id !== action.id) };
    case 'SET_BUDGET':
      return { ...state, budgetCategories: action.payload };
    default:
      return state;
  }
}

// ── App context ────────────────────────────────────────────────────────────────
interface AppContextType {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
}

const AppContext = createContext<AppContextType | null>(null);

export function useAppState() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppState must be used within AppProvider');
  return ctx;
}

// ── Nav ────────────────────────────────────────────────────────────────────────
const navItems: { tab: Tab; label: string; icon: React.ReactNode }[] = [
  { tab: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
  { tab: 'transactions', label: 'Transactions', icon: <ArrowLeftRight size={18} /> },
  { tab: 'reports', label: 'Reports', icon: <BarChart3 size={18} /> },
  { tab: 'debts', label: 'Debts', icon: <Users size={18} /> },
];

// ── Root component ─────────────────────────────────────────────────────────────
export default function App() {
  const [state, dispatch] = useReducer(appReducer, loadState());

  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const tabs: Tab[] = ['dashboard', 'transactions', 'reports', 'debts'];
  const activeIndex = tabs.indexOf(activeTab);
  
  const [refreshKey, setRefreshKey] = useState(0);

  const triggerRefresh = useCallback(() => setRefreshKey(k => k + 1), []);

  useEffect(() => {
    saveState(state);
  }, [state]);

  // Hide the bottom nav while the mobile keyboard is open.
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.visualViewport) {
        setIsKeyboardOpen(window.visualViewport.height < window.innerHeight * 0.85);
      }
    };
    
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => window.visualViewport?.removeEventListener('resize', handleResize);
  }, []);
  
  // Load persisted transactions and subscriptions. Recurring charges are confirmed manually.
  useEffect(() => {
    const loadData = async () => {
    try {
      const [txResult, recResult] = await Promise.all([
        supabase
          .from('parsed_transactions')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('recurring_payments')
          .select('*')
      ]);

      if (txResult.error) throw txResult.error;
      if (recResult.error) throw recResult.error;

      dispatch({
        type: 'SET_TRANSACTIONS',
        payload: (txResult.data as SupabaseRow[]).map(mapRow),
      });
      dispatch({
        type: 'SET_RECURRING',
        payload: recResult.data.map(mapRecurringRow),
      });
    } catch (err: any) {
      console.error('Database load failed:', err.message || err);
    }
  };

    loadData();
  }, [refreshKey]);


  return (
    <RefreshContext.Provider value={{ refreshKey, triggerRefresh }}>
      <AppContext.Provider value={{ state, dispatch }}>
        <div className="min-h-screen bg-canvas text-ink font-sans antialiased">
          <nav className="sticky top-0 z-40 hidden items-center justify-between border-b border-line bg-canvas/90 px-8 py-4 backdrop-blur-md md:flex">
            <div className="text-body-lg font-semibold tracking-tight text-ink">Finance</div>
            
            <div className="relative flex items-center gap-1">
              <div 
                className="absolute top-1.5 bottom-1.5 left-0 w-32 shrink-0 bg-accent-purple rounded-xl transition-all duration-300 ease-out z-0" 
                style={{
                  // Button width + gap, expressed relatively so the pill stays aligned at any zoom.
                  transform: `translateX(calc(${activeIndex * 100}% + ${activeIndex * 0.25}rem))`,
                }}
              />

              {navItems.map(item => (
                <button
                  key={item.tab}
                  onClick={() => setActiveTab(item.tab)}
                  className={`relative z-10 flex items-center justify-center gap-2 w-32 shrink-0 py-2 text-small font-semibold rounded-control transition-colors duration-300 ${
                    activeTab === item.tab
                      ? 'text-black'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {item.icon}
                  <span className="hidden lg:inline">{item.label}</span>
                </button>
              ))}
            </div>
          </nav>

          <nav className={`md:hidden fixed bottom-[-1px] left-0 right-0 z-40 grid grid-cols-4 bg-canvas/95 backdrop-blur-md border-t border-line pt-3 pb-5 px-0${
            isKeyboardOpen ? 'hidden' : 'grid'
          }`}>
            
            <div
              className="absolute bottom-1 left-0 top-1 z-0 w-1/4 scale-[0.88] rounded-control bg-accent-purple transition-all duration-300 ease-out"
              style={{
                transform: `translateX(${activeIndex * 100}%)`,
              }}
            />

            {navItems.map(item => (
              <button
                key={item.tab}
                onClick={() => setActiveTab(item.tab)}
                className={`relative z-10 flex flex-col items-center gap-1 pt-[6px] pb-[2px] rounded-xl transition-colors duration-300 ${
                  activeTab === item.tab
                    ? 'text-black'
                    : 'text-muted'
                }`}
              >
                {item.icon}
                <span className="text-tiny font-medium">{item.label}</span>
              </button>
            ))}
          </nav>
          
          <main className="px-4 pt-6 pb-24 md:px-8 md:pt-8 md:pb-8 max-w-6xl mx-auto">
            <div className={activeTab === 'dashboard' ? 'block' : 'hidden'}><Dashboard /></div>
            <div className={activeTab === 'transactions' ? 'block' : 'hidden'}><Transactions /></div>
            <div className={activeTab === 'reports' ? 'block' : 'hidden'}><Reports /></div>
            <div className={activeTab === 'debts' ? 'block' : 'hidden'}><Debts /></div>
          </main>

          <FloatingChatBar />
        </div>
      </AppContext.Provider>
    </RefreshContext.Provider>
  );
}
