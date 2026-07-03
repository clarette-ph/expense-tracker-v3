import { useState, useReducer, createContext, useContext, useCallback, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { Transaction, RecurringPayment, Debt, Category, Context, Tab, BudgetCategory } from './types';
import { seedRecurring, seedCategories, seedContexts } from './data/mockData';
import Dashboard from './components/dashboard/Dashboard';
import Transactions from './components/transactions/Transactions';
import Reports from './components/reports/Reports';
import Debts from './components/debts/Debts';
import FloatingChatBar from './components/shared/FloatingChatBar';
import { LayoutDashboard, ArrowLeftRight, BarChart3, Users } from 'lucide-react';
import { formatCurrencyShort, computeNextDueDate, addDays, dateToStr } from './lib/utils';

// ── Supabase client ────────────────────────────────────────────────────────────
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
);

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
      const parsed = JSON.parse(raw);
      return {
        ...defaultState,
        ...parsed,
        transactions: [],
        debts: [],
        categories: seedCategories,
        contexts: seedContexts,
        recurringPayments: seedRecurring,
      };
    }
  } catch {
    // ignore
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
    is_recurring: (row as any).is_recurring ?? false,
    is_coming: (row as any).is_coming ?? false,       
    is_upcoming: (row as any).is_coming ?? false,     
    // ── Add this line to map the debt partner column ────────────────
    debt_partner: (row as any).debt_partner || null, 
  };
}

function mapRecurringRow(r: any): RecurringPayment {
  return {
    id: String(r.id),
    user_id: r.user_id ? String(r.user_id) : '',
    created_at: r.created_at || new Date().toISOString(),
    name: String(r.name),
    amount: Number(r.amount), // Force convert string Numeric into a real JS Number
    category_id: String(r.category_id || ''),
    context_id: String(r.context_id || ''),
    start_date: String(r.start_date || ''),
    interval_type: String(r.interval_type || 'monthly'),
    interval_days: r.interval_days ? Number(r.interval_days) : undefined, 
    next_due_date: r.next_due_date ? String(r.next_due_date) : null,
    is_active: Boolean(r.is_active)
  };
}

function mapTransactionToDebt(row: any): Debt {
  const cat = seedCategories.find(c => c.name === row.category);
  const ctx = seedContexts.find(c => c.name === row.context);
  
  const desc = (row.description || '').toLowerCase();
  
  // 1. Determine direction based on common description keywords
  let direction: 'owed_to_me' | 'i_owe' = 'owed_to_me';
  if (
    desc.includes('borrow') || 
    desc.includes('borrowed') || 
    desc.includes('i owe') || 
    desc.includes('repay') || 
    desc.includes('pay back')
  ) {
    direction = 'i_owe';
  } else if (
    desc.includes('lent') || 
    desc.includes('lend') || 
    desc.includes('owe me')
  ) {
    direction = 'owed_to_me';
  }

  // 2. Check if the debt has been settled (e.g. negative amount or "paid back" in description)
  const is_settled = row.amount < 0 || desc.includes('paid back') || desc.includes('settled') || desc.includes('repaid');

  return {
    id: row.id,
    user_id: 'user-001',
    created_at: row.created_at,
    person_name: row.debt_partner,
    amount: Math.abs(row.amount), // Debt values are typically stored as positive numbers
    direction,
    description: row.description,
    category_id: cat?.id ?? 'cat-exp-12', // Default to Gifts category
    context_id: ctx?.id ?? 'ctx-1',
    is_settled,
    settled_at: is_settled ? row.created_at : undefined,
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

const [activeTab, setActiveTab] = useState<'dashboard' | 'transactions' | 'reports' | 'debts'>('dashboard');
  
  // Clean, plain JS calculation (Requires no imports and cannot throw ReferenceErrors!)
  const tabs = ['dashboard', 'transactions', 'reports', 'debts'];
  const activeIndex = tabs.indexOf(activeTab);
  
  const [refreshKey, setRefreshKey] = useState(0);

  const triggerRefresh = useCallback(() => setRefreshKey(k => k + 1), []);

  const processedSubsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    saveState(state);
  }, [state]);

// ── Keyboard Detection on Mobile ──────────────────────────────────────────────
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.visualViewport) {
        // If the visual viewport height shrinks significantly below the screen height,
        // it means the virtual keyboard is open [1.3.1].
        setIsKeyboardOpen(window.visualViewport.height < window.innerHeight * 0.85);
      }
    };
    
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => window.visualViewport?.removeEventListener('resize', handleResize);
  }, []);
  
// ── 3. Unified Database Load & Auto-Billing Ledger (Fully balanced, idempotent & loop-free) ──
useEffect(() => {
  const loadDataAndAutoBill = async () => {
    try {
      // Fetch both collections in parallel to guarantee we have the latest transaction list before auto-billing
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

      const latestTransactions = (txResult.data as SupabaseRow[]).map(mapRow);
      const latestRecurring = recResult.data.map(mapRecurringRow);

      dispatch({ type: 'SET_TRANSACTIONS', payload: latestTransactions });
      dispatch({ type: 'SET_RECURRING', payload: latestRecurring });

      // Zero-dependency local date string (YYYY-MM-DD) in Vietnam timezone (UTC+7)
      const localDate = new Date(new Date().getTime() + 7 * 60 * 60 * 1000);
      const todayStr = localDate.toISOString().split('T')[0];

      const duePayments = latestRecurring.filter(
        r => r.is_active && r.next_due_date && r.next_due_date <= todayStr
      );

      if (duePayments.length > 0) {
        let hasUpdatedSchedule = false;

        for (const r of duePayments) {
          const lockKey = `${r.id}_${r.next_due_date}`;

          // 1. Session Lock: Skip if this specific due date has already been handled in this browser session
          if (processedSubsRef.current.has(lockKey)) {
            continue;
          }
          processedSubsRef.current.add(lockKey);

          // 2. Idempotency Check: Verify if a charge already exists in database for this specific due date
          const isAlreadyBilled = latestTransactions.some(
            t => t.description === `${r.name} subscription charge` && t.date === r.next_due_date
          );

          if (!isAlreadyBilled) {
            const catName = seedCategories.find(c => c.id === r.category_id)?.name || 'Subscriptions';
            const ctxName = seedContexts.find(c => c.id === r.context_id)?.name || 'Personal';

            // Auto-log the missing transaction
            const { error: insErr } = await supabase.from('parsed_transactions').insert({
              amount: r.amount,
              type: 'Expense',
              category: catName,
              context: ctxName,
              description: `${r.name} subscription charge`,
              date: r.next_due_date,
            });

            if (insErr) {
              console.error('Auto-billing database insert failed:', insErr.message);
            }
          }

          // 3. Calculate the next cycle's due date safely by advancing exactly one interval first
          let nextDueDate = r.next_due_date;
          if (r.interval_type === 'weekly') {
            nextDueDate = addDays(r.next_due_date, 7);
          } else if (r.interval_type === 'biweekly') {
            nextDueDate = addDays(r.next_due_date, 14);
          } else if (r.interval_type === 'monthly') {
            const d = new Date(r.next_due_date + 'T00:00:00');
            const monthsToAdd = r.interval_days && r.interval_days > 0 ? r.interval_days : 1;
            d.setMonth(d.getMonth() + monthsToAdd);
            nextDueDate = dateToStr(d);
          } else if (r.interval_type === 'custom' && r.interval_days) {
            nextDueDate = addDays(r.next_due_date, r.interval_days);
          } else if (r.interval_type === 'yearly') {
            const d = new Date(r.next_due_date + 'T00:00:00');
            d.setFullYear(d.getFullYear() + 1);
            nextDueDate = dateToStr(d);
          } else {
            nextDueDate = addDays(r.next_due_date, 30); // Default fallback
          }

          // Fast-forward to the future if it is still in the past (using your safe utils helper)
          nextDueDate = computeNextDueDate(nextDueDate, r.interval_type, r.interval_days);

          // Advance schedule in database
          const { error: updErr } = await supabase
            .from('recurring_payments')
            .update({ next_due_date: nextDueDate })
            .eq('id', r.id);

          if (updErr) {
            console.error('Failed to advance subscription schedule:', updErr.message);
          } else {
            hasUpdatedSchedule = true;
          }
        }

        if (hasUpdatedSchedule) {
          triggerRefresh();
        }
      }
    } catch (err: any) {
      console.error('Unified load & auto-billing failed:', err.message || err);
    }
  };

  loadDataAndAutoBill();
}, [refreshKey]);

  const renderTab = useCallback(() => {
    switch (activeTab) {
      case 'dashboard':    return <Dashboard />;
      case 'transactions': return <Transactions />;
      case 'reports':      return <Reports />;
      case 'debts':        return <Debts />;
      default:             return <Dashboard />;
    }
  }, [activeTab]);

  return (
    <RefreshContext.Provider value={{ refreshKey, triggerRefresh }}>
      <AppContext.Provider value={{ state, dispatch }}>
        <div className="min-h-screen bg-[#181818] text-[#FFFFFF] font-sans antialiased">
{/* Desktop nav (Header slides smoothly on tap with no letter spacing) */}
<nav className="hidden md:flex items-center justify-between px-8 py-4 sticky top-0 z-40 bg-[#181818]/90 backdrop-blur-md border-b border-[#333333]">
            <div className="text-sm font-semibold tracking-tight text-[#FFFFFF]">Finance</div>
            
            <div className="relative flex items-center gap-1">
              {/* Added shrink-0 and changed left-1 to left-0 */}
              <div 
                className="absolute top-1.5 bottom-1.5 left-0 w-32 shrink-0 bg-[#B2A8D6] rounded-xl transition-all duration-300 ease-out z-0" 
                style={{
                  transform: `translateX(${activeIndex * 132}px)`, // 128px button + 4px gap = 132px step
                }}
              />

              {navItems.map(item => (
                <button
                  key={item.tab}
                  onClick={() => setActiveTab(item.tab)}
                  // Added shrink-0 to prevent browser layout shrinking on desktop
                  className={`relative z-10 flex items-center justify-center gap-2 w-32 shrink-0 py-2 text-xs font-semibold rounded-xl transition-colors duration-300 ${
                    activeTab === item.tab
                      ? 'text-[#000000]'
                      : 'text-[#8B8B8B] hover:text-[#FFFFFF]'
                  }`}
                >
                  {item.icon}
                  <span className="hidden lg:inline">{item.label}</span>
                </button>
              ))}
            </div>
          </nav>

{/* Mobile bottom nav (100% mathematically aligned on iPhones) */}
          {/* Mobile bottom nav (Perfect iOS Safe-Area alignment) */}
          <nav className={`md:hidden fixed bottom-[-1px] left-0 right-0 z-40 grid grid-cols-4 bg-[#181818]/95 backdrop-blur-md border-t border-[#333333] pt-3 pb-5 px-0 ${ // Changed py-3 to pt-3 pb-5
            isKeyboardOpen ? 'hidden' : 'grid'
          }`}>
            
            {/* Smooth Sliding Pill Background (Set to w-1/4 with scale-90 to create automatic margins) */}
            <div 
              className="absolute top-1 bottom-1 left-0 w-1/4 bg-[#B2A8D6] rounded-xl transition-all duration-300 ease-out z-0 scale-[0.88]" // Removed left-2 and added scale-[0.88]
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
                    ? 'text-[#000000]'
                    : 'text-[#8B8B8B]'
                }`}
              >
                {item.icon}
                <span className="text-[9px] font-medium">{item.label}</span>
              </button>
            ))}
          </nav>
          
          {/* Main layout container (Preserves tab selections, AI caches, and scroll states across tab switches) */}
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
