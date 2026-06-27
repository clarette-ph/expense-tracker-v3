import { useState, useMemo, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Transaction, RecurringPayment } from '../../types';
import { useAppState, useRefresh } from '../../App';
import Modal from '../shared/Modal';
import BrutalistInput from '../shared/BrutalistInput';
import BrutalistSelect from '../shared/BrutalistSelect';
import BrutalistToggle from '../shared/BrutalistToggle';
import { getTodayStr, computeNextDueDate } from '../../lib/utils';
import { getIcon as getCategoryIcon } from '../../lib/icons'; // Adjust relative path if needed

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
);

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction?: Transaction | null;
  mode?: 'transaction' | 'recurring';
  recurring?: RecurringPayment | null;
}

export default function TransactionModal({ isOpen, onClose, transaction, mode = 'transaction', recurring }: TransactionModalProps) {
  const { state, dispatch } = useAppState();
  const { triggerRefresh } = useRefresh();
  const isEdit = mode === 'transaction' ? !!transaction : !!recurring;

  const today = getTodayStr();

  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [contextId, setContextId] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Declare once at the top level of the component (with null-safety guards)
  const cleanId = transaction?.id?.startsWith('upcoming-') 
    ? transaction.id.replace('upcoming-', '') 
    : transaction?.id;

  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recCategory, setRecCategory] = useState('');
  const [recContext, setRecContext] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [intervalType, setIntervalType] = useState<RecurringPayment['interval_type']>('monthly');
  const [customEnabled, setCustomEnabled] = useState(false);
  const [customDays, setCustomDays] = useState('10');
  const [durationRepeats, setDurationRepeats] = useState('');

  // Populate form from props whenever modal opens or transaction changes
  useEffect(() => {
    if (!isOpen) return;
    setSaveError(null);
    if (mode === 'transaction') {
      setType(transaction?.type ?? 'expense');
      setDate(transaction?.date ?? today);
      setAmount(transaction?.amount != null ? String(transaction.amount) : '');
      setDescription(transaction?.description ?? '');
      setCategoryId(transaction?.category_id ?? state.categories[0]?.id ?? '');
      setContextId(transaction?.context_id ?? state.contexts[0]?.id ?? '');
    } else {
      setRecName(recurring?.name ?? '');
      setRecAmount(recurring?.amount != null ? String(recurring.amount) : '');
      setRecCategory(recurring?.category_id ?? state.categories[0]?.id ?? '');
      setRecContext(recurring?.context_id ?? state.contexts[0]?.id ?? '');
      setStartDate(recurring?.start_date ?? today);
      setIntervalType(recurring?.interval_type ?? 'monthly');
      setCustomEnabled(recurring?.interval_type === 'custom');
      setCustomDays(recurring?.interval_days ? String(recurring.interval_days) : '10');
      setDurationRepeats(recurring?.duration_repeats ? String(recurring.duration_repeats) : '');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, transaction, recurring, mode]);

  const categoryOptions = useMemo(() => {
    if (mode === 'transaction') {
      if (type === 'income') return state.categories.filter(c => c.id.startsWith('cat-income')).map(c => ({ value: c.id, label: c.name }));
      return state.categories.filter(c => c.id.startsWith('cat-exp')).map(c => ({ value: c.id, label: c.name }));
    }
    return state.categories.filter(c => c.id.startsWith('cat-exp')).map(c => ({ value: c.id, label: c.name }));
  }, [state.categories, type, mode]);

  const contextOptions = useMemo(() => state.contexts.map(c => ({ value: c.id, label: c.name })), [state.contexts]);

  const intervalOptions = [
    { value: 'weekly', label: 'Weekly' },
    { value: 'biweekly', label: 'Bi-weekly' },
    { value: 'monthly', label: 'Monthly' },
  ];

  const reset = () => {
    setType('expense'); setDate(today); setAmount(''); setDescription('');
    setCategoryId(state.categories[0]?.id ?? ''); setContextId(state.contexts[0]?.id ?? '');
    setRecName(''); setRecAmount(''); setRecCategory(state.categories[0]?.id ?? '');
    setRecContext(state.contexts[0]?.id ?? ''); setStartDate(today);
    setIntervalType('monthly'); setCustomEnabled(false); setCustomDays('10'); setDurationRepeats('');
    setSaveError(null); setIsSaving(false);
  };

  const handleClose = () => { reset(); onClose(); };

  const getCategoryName = (id: string) => state.categories.find(c => c.id === id)?.name ?? 'Unknown';
  const getContextName = (id: string) => state.contexts.find(c => c.id === id)?.name ?? 'Unknown';

  const handleSaveTransaction = async () => {
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0 || !description.trim()) return;
    setSaveError(null);
    setIsSaving(true);

    const catName = getCategoryName(categoryId);
    const ctxName = getContextName(contextId);

    try {
      if (transaction) {
        // Clean up the ID by removing any frontend "upcoming-" prefix
        const cleanId = transaction.id.startsWith('upcoming-') 
          ? transaction.id.replace('upcoming-', '') 
          : transaction.id;

        let error;

        // Auto-route based on whether the transaction is recurring or a standard transaction
        if (transaction.is_recurring) {
          const { error: err } = await supabase
            .from('recurring_payments')
            .update({
              name: description.trim(),
              amount: numAmount,
              next_due_date: date,
            })
            .eq('id', cleanId);
          error = err;
        } else {
          const { error: err } = await supabase
            .from('parsed_transactions')
            .update({
              amount: numAmount,
              type: type === 'income' ? 'Income' : 'Expense',
              category: catName,
              context: ctxName,
              description: description.trim(),
              date,
            })
            .eq('id', cleanId);
          error = err;
        }
        if (error) {
          console.error('Supabase update error:', error.message);
          setSaveError('Failed to update transaction.');
          return;
        }
        triggerRefresh();
      } else {
        // New transaction via local dispatch (AI flow handles inserts via edge fn)
        const payload: Transaction = {
          id: `t-${Date.now()}`,
          user_id: 'mock-user-001',
          created_at: new Date().toISOString(),
          date, type, amount: numAmount, description: description.trim(),
          category_id: categoryId, context_id: contextId, is_recurring: false,
        };
        dispatch({ type: 'ADD_TRANSACTION', payload });
        // Also persist to Supabase
        const { error } = await supabase
          .from('parsed_transactions')
          .insert({
            amount: numAmount,
            type: type === 'income' ? 'Income' : 'Expense',
            category: catName,
            context: ctxName,
            description: description.trim(),
            date,
          });
        if (error) {
          console.error('Supabase insert error:', error.message);
          setSaveError('Saved locally but failed to persist to database.');
          return;
        }
        triggerRefresh();
      }
      handleClose();
    } catch (err) {
      console.error('Save transaction error:', err);
      setSaveError('Unexpected error. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveRecurring = () => {
    const numAmount = Number(recAmount);
    if (!numAmount || numAmount <= 0 || !recName.trim()) return;
    const effectiveInterval: RecurringPayment['interval_type'] = customEnabled ? 'custom' : intervalType;
    const intervalDays = customEnabled ? Number(customDays) || 10 : undefined;
    const payload: RecurringPayment = {
      id: recurring?.id ?? `r-${Date.now()}`,
      user_id: recurring?.user_id ?? 'mock-user-001',
      created_at: recurring?.created_at ?? new Date().toISOString(),
      name: recName.trim(), amount: numAmount, category_id: recCategory, context_id: recContext,
      start_date: startDate, interval_type: effectiveInterval, interval_days: intervalDays,
      duration_repeats: durationRepeats ? Number(durationRepeats) : undefined,
      next_due_date: computeNextDueDate(startDate, effectiveInterval, intervalDays),
      is_active: true,
    };
    dispatch({ type: recurring ? 'UPDATE_RECURRING' : 'ADD_RECURRING', payload });
    handleClose();
  };

const handleDeleteTransaction = async () => {
    if (!transaction) return;
    setSaveError(null);
    setIsSaving(true);

    try {
      let error;

      if (transaction.is_recurring) {
        // Delete the subscription from the recurring_payments table
        const { error: err } = await supabase
          .from('recurring_payments')
          .delete()
          .eq('id', cleanId);
        error = err;
        
        if (!error) {
          dispatch({ type: 'DELETE_RECURRING', id: cleanId });
        }
      } else {
        // Delete the transaction from the parsed_transactions table
        const { error: err } = await supabase
          .from('parsed_transactions')
          .delete()
          .eq('id', cleanId);
        error = err;

        if (!error) {
          dispatch({ type: 'DELETE_TRANSACTION', id: cleanId });
        }
      }

      if (error) {
        console.error('Supabase delete error:', error.message);
        setSaveError('Failed to delete transaction.');
        return;
      }

      handleClose();
    } catch (err) {
      console.error('Delete transaction error:', err);
      setSaveError('Unexpected error. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

const handleDeleteRecurring = async () => {
    if (!recurring) return;
    setSaveError(null);
    setIsSaving(true);

    // Clean up the ID by removing any frontend "upcoming-" prefix
    const cleanId = recurring.id.startsWith('upcoming-') 
      ? recurring.id.replace('upcoming-', '') 
      : recurring.id;

    try {
      // 1. Delete the subscription from your Supabase database
      const { error } = await supabase
        .from('recurring_payments')
        .delete()
        .eq('id', cleanId);

      if (error) {
        console.error('Supabase delete recurring error:', error.message);
        setSaveError('Failed to delete subscription from database.');
        return;
      }

      // 2. Delete the subscription from your React frontend state
      dispatch({ type: 'DELETE_RECURRING', id: cleanId });
      
      // 3. Close the modal
      handleClose();
    } catch (err) {
      console.error('Delete recurring error:', err);
      setSaveError('Unexpected error. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const btnBase = 'font-medium tracking-normal uppercase text-xs py-2 rounded-xl transition-all';

return (
    <Modal 
      isOpen={isOpen} 
      onClose={handleClose} 
      title={mode === 'transaction' ? (isEdit ? 'Edit Transaction' : 'Add Transaction') : (isEdit ? 'Edit Recurring' : 'Add Recurring')}
    >
      {mode === 'transaction' ? (
        <div className="flex flex-col gap-2.5"> {/* Extremely compact gap-2.5 */}
          
          {/* A. Type Toggle */}
          <BrutalistToggle 
            label="Type" 
            checked={type === 'income'} 
            onChange={v => setType(v ? 'income' : 'expense')} 
            options={['EXPENSE', 'INCOME']} 
          />

          {/* B. Compact Inputs (Sized down padding to py-1.5, px-2.5 and text-xs) */}
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="text-[9.5px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Description</label>
              <input 
                type="text" 
                value={description} 
                onChange={(e) => setDescription(e.target.value)} 
                placeholder="What was this for?" 
                className="w-full bg-[#1e1e1e] border border-[#333333] text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#B2A8D6]"
              />
            </div>
            <div>
              <label className="text-[9.5px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Amount</label>
              <input 
                type="number" 
                value={amount} 
                onChange={(e) => setAmount(e.target.value)} 
                placeholder="0" 
                className="w-full bg-[#1e1e1e] border border-[#333333] text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#B2A8D6]"
              />
            </div>
          </div>

          {/* Date Input (Compact) */}
          <div>
            <label className="text-[9.5px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Date</label>
            <input 
              type="date" 
              value={date} 
              onChange={(e) => setDate(e.target.value)} 
              className="w-full bg-[#1e1e1e] border border-[#333333] text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#B2A8D6]"
            />
          </div>

          {/* C. Compact Category Grid (5-column, no scrollbars, exact icons!) */}
          <div>
            <label className="text-[9.5px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Category</label>
            <div className="grid grid-cols-5 gap-1.5 p-1 bg-[#141414] border border-[#333333] rounded-xl overflow-visible">
              {state.categories
                .filter(c => type === 'income' ? c.id.startsWith('cat-income') : c.id.startsWith('cat-exp'))
                .map((cat) => {
                  const Icon = getIcon(cat.icon_name); // Resolves the exact icon
                  const isSelected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex flex-col items-center justify-center py-2 px-0.5 rounded-xl border transition-all ${
                        isSelected 
                          ? 'border-white bg-white/10 text-white' 
                          : 'border-[#333333] bg-[#1e1e1e] text-gray-400 hover:border-gray-500'
                      }`}
                    >
                      <Icon size={13} style={{ color: cat.color }} />
                      <span className="text-[8.5px] font-medium mt-1 truncate w-full text-center px-0.5">{cat.name}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* D. Compact Context Pills (No scrollbars) */}
          <div>
            <label className="text-[9.5px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Context</label>
            <div className="flex flex-wrap gap-1">
              {state.contexts.map((ctx) => {
                const isSelected = contextId === ctx.id;
                return (
                  <button
                    key={ctx.id}
                    type="button"
                    onClick={() => setContextId(ctx.id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all ${
                      isSelected 
                        ? 'bg-[#D3DFD4] text-black border-[#D3DFD4]' 
                        : 'bg-[#1e1e1e] text-gray-400 border-[#333333] hover:border-gray-500'
                    }`}
                  >
                    {ctx.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* E. Action Buttons */}
          {saveError && <p className="text-[11px] text-[#FF613D] font-bold">{saveError}</p>}
          
          <div className="flex gap-2.5 mt-1">
            <button onClick={handleSaveTransaction} disabled={isSaving} className={`flex-1 bg-[#D3F5E4] text-[#1a1a1a] ${btnBase} px-4 disabled:opacity-50`}>
              {isSaving ? 'Saving...' : 'Save'}
            </button>
            {isEdit && (
              <button onClick={handleDeleteTransaction} disabled={isSaving} className={`px-4 border border-[#555555] text-[#FFFFFF] ${btnBase} hover:bg-[#333333] disabled:opacity-50`}>
                Delete
              </button>
            )}
            <button onClick={handleClose} className={`px-4 border border-[#333333] text-[#8B8B8B] ${btnBase} hover:border-[#555555]`}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        // ── RESTORED FULL RECURRING PAYMENTS FORM ──
        <div className="flex flex-col gap-3">
          <BrutalistToggle 
            label="Custom Interval" 
            checked={customEnabled} 
            onChange={setCustomEnabled} 
            options={['STANDARD', 'CUSTOM']} 
          />
          {customEnabled ? (
            <BrutalistInput 
              label="Every X Days" 
              type="number" 
              value={customDays} 
              onChange={setCustomDays} 
              placeholder="e.g. 5, 22" 
            />
          ) : (
            <BrutalistSelect 
              label="Interval" 
              value={intervalType} 
              onChange={v => setIntervalType(v as RecurringPayment['interval_type'])} 
              options={intervalOptions} 
            />
          )}
          
          <div className="flex gap-3 mt-1">
            <button onClick={handleSaveRecurring} className={`flex-1 bg-[#D3F5E4] text-[#1a1a1a] ${btnBase} px-4`}>
              Save
            </button>
            {isEdit && (
              <button onClick={handleDeleteRecurring} className={`px-4 border border-[#555555] text-[#FFFFFF] ${btnBase} hover:bg-[#333333]`}>
                Delete
              </button>
            )}
            <button onClick={handleClose} className={`px-4 border border-[#333333] text-[#8B8B8B] ${btnBase} hover:border-[#555555]`}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
