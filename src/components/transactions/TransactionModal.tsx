import { useState, useMemo, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Transaction, RecurringPayment } from '../../types';
import { useAppState, useRefresh } from '../../App';
import Modal from '../shared/Modal';
import BrutalistInput from '../shared/BrutalistInput';
import BrutalistSelect from '../shared/BrutalistSelect';
import BrutalistToggle from '../shared/BrutalistToggle';
import { getTodayStr, computeNextDueDate } from '../../lib/utils';
import { getIcon } from '../../lib/icons';
import { seedCategories, seedContexts } from '../../data/mockData';
import { ChevronDown, Sparkles } from 'lucide-react';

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
  const [catExpanded, setCatExpanded] = useState(false);
  const [intervalExpanded, setIntervalExpanded] = useState(false); // Controls standard interval selector

  // Safe toggles to ensure only one dropdown is open at a time
  const toggleCat = () => {
    setCatExpanded(!catExpanded);
    setIntervalExpanded(false);
  };

  const toggleInterval = () => {
    setIntervalExpanded(!intervalExpanded);
    setCatExpanded(false);
  };
  const [contextId, setContextId] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Added customUnit state for the immersive days/weeks/months selector
  const [customUnit, setCustomUnit] = useState<'days' | 'weeks' | 'months'>('days');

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
      setCategoryId(transaction?.category_id ?? ''); // Default to "" (No selection)
      setContextId(transaction?.context_id ?? '');   // Default to "" (No selection)
    } else {
      setRecName(recurring?.name ?? '');
      setRecAmount(recurring?.amount != null ? String(recurring.amount) : '');
      setRecCategory(recurring?.category_id ?? ''); // Default to "" (No selection)
      setRecContext(recurring?.context_id ?? '');   // Default to "" (No selection)
      setStartDate(recurring?.start_date ?? today);
      setIntervalType(recurring?.interval_type ?? 'monthly');
      
      // Safe custom interval parsing
      const isCustom = recurring?.interval_type === 'custom';
      setCustomEnabled(isCustom);
      if (isCustom && recurring?.interval_days) {
        const totalDays = recurring.interval_days;
        if (totalDays % 30 === 0) {
          setCustomDays(String(totalDays / 30));
          setCustomUnit('months');
        } else if (totalDays % 7 === 0) {
          setCustomDays(String(totalDays / 7));
          setCustomUnit('weeks');
        } else {
          setCustomDays(String(totalDays));
          setCustomUnit('days');
        }
      } else {
        setCustomDays(recurring?.interval_days ? String(recurring.interval_days) : '');
        setCustomUnit('days');
      }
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

// Save or Update subscription directly in Supabase recurring_payments table
  // Save or Update subscription directly in Supabase recurring_payments table
  const handleSaveRecurring = async () => {
    const numAmount = Number(recAmount);
    if (!numAmount || numAmount <= 0 || !recName.trim()) {
      setSaveError('Please fill in Name and Amount.');
      return;
    }
    if (!recCategory) {
      setSaveError('Please select a Category.');
      return;
    }
    if (!recContext) {
      setSaveError('Please select a Context.');
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    const effectiveInterval: RecurringPayment['interval_type'] = customEnabled ? 'custom' : intervalType;
    
    // Calculate final days based on standard vs custom days/weeks/months selection
    let intervalDays = undefined;
    if (customEnabled) {
      let days = parseInt(customDays);
      if (isNaN(days) || days <= 0) {
        setSaveError('Please enter a valid custom number.');
        setIsSaving(false);
        return;
      }
      if (customUnit === 'weeks') days *= 7;
      else if (customUnit === 'months') days *= 30;
      intervalDays = days;
    }

    // === ADD THIS DIAGNOSTIC LOG ===
    console.log("=== SAVE RECURRING DIAGNOSTICS ===");
    console.log("customEnabled:", customEnabled);
    console.log("customDays Input Value:", customDays);
    console.log("customUnit Selection:", customUnit);
    console.log("Calculated intervalDays:", intervalDays);
    console.log("==================================");

    const cleanId = recurring?.id?.startsWith('upcoming-') 
      ? recurring.id.replace('upcoming-', '') 
      : recurring?.id;

    try {
      const payload: RecurringPayment = {
        id: cleanId ?? `r-${Date.now()}`,
        user_id: recurring?.user_id ?? 'mock-user-001',
        created_at: recurring?.created_at ?? new Date().toISOString(),
        name: recName.trim(), 
        amount: numAmount, 
        category_id: recCategory, 
        context_id: recContext,
        start_date: startDate, 
        interval_type: effectiveInterval, 
        interval_days: intervalDays,
        duration_repeats: durationRepeats ? Number(durationRepeats) : undefined,
        next_due_date: computeNextDueDate(startDate, effectiveInterval, intervalDays),
        is_active: true,
      };

      if (recurring && cleanId) {
        // A. UPDATE existing subscription in Supabase
        const { error } = await supabase
          .from('recurring_payments')
          .update({
            name: payload.name,
            amount: payload.amount,
            category_id: payload.category_id,
            context_id: payload.context_id,
            start_date: payload.start_date,
            interval_type: payload.interval_type,
            interval_days: payload.interval_days,
            duration_repeats: payload.duration_repeats,
            next_due_date: payload.next_due_date,
          })
          .eq('id', cleanId);

        if (error) throw error;
        
        // Dispatch standard react state update
        dispatch({ type: 'UPDATE_RECURRING', payload });
      } else {
        // B. INSERT brand-new subscription into Supabase
        const { error } = await supabase
          .from('recurring_payments')
          .insert({
            name: payload.name,
            amount: payload.amount,
            category_id: payload.category_id,
            context_id: payload.context_id,
            start_date: payload.start_date,
            interval_type: payload.interval_type,
            interval_days: payload.interval_days,
            duration_repeats: payload.duration_repeats,
            next_due_date: payload.next_due_date,
            is_active: payload.is_active,
          });

        if (error) throw error;

        // Dispatch standard react state insert
        dispatch({ type: 'ADD_RECURRING', payload });
      }

      // Trigger global refresh to reload lists on the dashboard
      triggerRefresh();
      handleClose();
    } catch (err: any) {
      console.error('Supabase save recurring error:', err);
      setSaveError(err.message || 'Failed to save subscription.');
    } finally {
      setIsSaving(false);
    }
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

const labelBase = "text-xs font-semibold text-[#666666] tracking-wider uppercase block mb-1.5"; // Standardized labels

  // Determine active Category and Context IDs dynamically based on whether you are editing a Transaction or a Recurring payment
  const activeCatId = mode === 'transaction' ? categoryId : recCategory;
  const activeCtxId = mode === 'transaction' ? contextId : recContext;

return (
    <Modal 
      isOpen={isOpen} 
      onClose={handleClose} 
      title={mode === 'transaction' ? (isEdit ? 'Edit Transaction' : 'Add Transaction') : (isEdit ? 'Edit Recurring' : 'Add Recurring')}
    >
      {/* Dynamic heights locked to h-[420px] and h-[515px] to guarantee zero layout scrolling */}
      <div className={`flex flex-col justify-start gap-3 -mt-1.5 relative ${
        mode === 'transaction' ? 'h-[460px]' : 'h-[540px]'
      }`}>
        
        {/* A. Dynamic Header Toggle */}
        {mode === 'transaction' ? (
          <BrutalistToggle 
            label="Type" 
            checked={type === 'income'} 
            onChange={v => setType(v ? 'income' : 'expense')} 
            options={['EXPENSE', 'INCOME']} 
            activeColors={['bg-[#978DAC]', 'bg-[#D3F5E4]']}
          />
        ) : null}

        {/* B. SHARED COMPACT FORM FIELDS */}
        {/* Row 1: Description (Full Width) */}
        <div>
          <label className={labelBase}>{mode === 'transaction' ? 'Description' : 'Name'}</label>
          <input 
            type="text" 
            value={mode === 'transaction' ? description : recName} 
            onChange={(e) => mode === 'transaction' ? setDescription(e.target.value) : setRecName(e.target.value)} 
            placeholder={mode === 'transaction' ? "What was this for?" : "Subscription Name"} 
            className="w-full bg-[#1A1A1A] border border-[#333333] text-[#FFFFFF] text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] font-mono" // Matches unselected bg and monospace
          />
        </div>

        {/* Row 2: Amount & Date Side-by-Side (Compact & Symmetric) */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelBase}>Amount</label>
            <input 
              type="number" 
              value={mode === 'transaction' ? amount : recAmount} 
              onChange={(e) => mode === 'transaction' ? setAmount(e.target.value) : setRecAmount(e.target.value)} 
              placeholder="0" 
              className="w-full bg-[#1A1A1A] border border-[#333333] text-[#FFFFFF] text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] font-mono" // Matches unselected bg and monospace
            />
          </div>
          <div>
            <label className={labelBase}>{mode === 'transaction' ? 'Date' : 'Start Date'}</label>
            <input 
              type="date" 
              value={mode === 'transaction' ? date : startDate} 
              onChange={(e) => mode === 'transaction' ? setDate(e.target.value) : setStartDate(e.target.value)} 
              className="w-full bg-[#1A1A1A] border border-[#333333] text-[#FFFFFF] text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] font-mono" // Matches unselected bg and monospace
            />
          </div>
        </div>

      {/* C. Clean Absolute Category Dropdown (2-Column, auto-collapsing, click-outside close) */}
        <div className="relative">
          <label className={labelBase}>Category</label>
          <button
            type="button"
            onClick={toggleCat}
            className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-1.5 px-2.5 rounded-xl flex items-center justify-between focus:outline-none"
          >
            <div className="flex items-center gap-2">
              {activeCatId ? (
                (() => {
                  const activeCat = seedCategories.find(c => c.id === activeCatId);
                  const ActiveIcon = activeCat ? getIcon(activeCat.icon_name) : null;
                  return ActiveIcon ? <ActiveIcon size={14} className="text-white" /> : null;
                })()
              ) : null}
              <span className={`font-mono tracking-wider uppercase ${activeCatId ? "text-white" : "text-gray-400 font-medium"}`}>
                {activeCatId ? seedCategories.find(c => c.id === activeCatId)?.name : "Select Category..."}
              </span>
            </div>
            <ChevronDown size={14} className={`text-gray-400 mr-2 transition-transform duration-300 ${catExpanded ? 'rotate-180' : ''}`} />
          </button>

          {/* Simple Dropdown list directly below the button */}
          {catExpanded && (
            <>
              {/* Invisible backdrop - clicking outside closes the selector */}
              <div className="fixed inset-0 z-40" onClick={() => setCatExpanded(false)} />
              
              {/* Standardized dropdown menu floating above other selectors */}
              <div className="absolute top-[calc(100%+4px)] left-0 right-0 z-50 p-1.5 bg-[#1A1A1A] border border-[#333333] rounded-xl shadow-2xl">
                <div className="grid grid-cols-2 gap-1 max-h-[160px] overflow-y-auto scrollbar-none">
                  {seedCategories
                    .filter(c => type === 'income' ? c.id.startsWith('cat-income') : c.id.startsWith('cat-exp'))
                    .map((cat) => {
                      const Icon = getIcon(cat.icon_name);
                      const isSelected = activeCatId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            if (mode === 'transaction') {
                              setCategoryId(cat.id);
                            } else {
                              setRecCategory(cat.id);
                            }
                            setCatExpanded(false); // Auto-collapse on selection!
                          }}
                          // Added "group" class to support child hover styling
                          className={`group flex items-center gap-1 px-3 py-1.5 text-left text-xs uppercase font-semibold rounded-lg transition-colors justify-start ${
                            isSelected 
                              ? 'bg-[#978DAC] text-black font-bold' 
                              : 'text-gray-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          {/* Added group-hover:text-white so icon changes to white with the text */}
                          <Icon size={13} className={isSelected ? 'text-black' : 'text-gray-400 transition-colors group-hover:text-white'} />
                          <span className="truncate w-full">{cat.name}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* D. Context Pills (Monospace, uppercase, locked border, hover light gray bg) */}
        <div>
          <label className={labelBase}>Context</label>
          <div className="flex flex-wrap gap-1">
            {seedContexts.map((ctx) => {
              const isSelected = activeCtxId === ctx.id;
              return (
                <button
                  key={ctx.id}
                  type="button"
                  onClick={() => mode === 'transaction' ? setContextId(ctx.id) : setRecContext(ctx.id)}
                  // Added uppercase and removed hover:border-gray-500 to lock the border color
                  className={`px-3 py-1.5 rounded-xl text-xs uppercase border border-[#333333] transition-all ${
                    isSelected 
                      ? 'bg-[#D3DFD4] text-black border-[#D3DFD4] font-semibold' 
                      : 'bg-[#1A1A1A] text-gray-400 hover:bg-white/5' // Border color stays #333333 on hover
                  }`}
                >
                  {ctx.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* E. Custom Interval & Select Block (Custom Brutalist Floating Dropdown) */}
        {mode === 'recurring' && (
          <div className="flex flex-col gap-3">
            <BrutalistToggle 
              label="Custom Interval" 
              checked={customEnabled} 
              onChange={(v) => {
                setCustomEnabled(v);
                setIntervalExpanded(false);
              }} 
              options={['STANDARD', 'CUSTOM']} 
              activeColors={['bg-[#978DAC]', 'bg-[#D3F5E4]']}
            />
            {customEnabled ? (
              // Immersive Custom Days/Weeks/Months Selector
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-1">
                  <label className={labelBase}>Every</label>
                  <input 
                    type="number" 
                    value={customDays} 
                    onChange={(e) => setCustomDays(e.target.value)} 
                    placeholder="e.g. 5" 
                    className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] tracking-wider font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className={labelBase}>Unit</label>
                  <div className="flex bg-[#1A1A1A] rounded-2xl p-1 border border-[#333333] h-[32px] items-center relative overflow-hidden select-none">
                    <div 
                      className="absolute top-1 bottom-1 left-1 w-[calc(33.33%-2px)] bg-[#D3F5E4] rounded-xl transition-all duration-300 ease-out z-0"
                      style={{
                        transform: `translateX(${customUnit === 'days' ? '0%' : customUnit === 'weeks' ? '100%' : '200%'})`,
                      }}
                    />
                    {(['days', 'weeks', 'months'] as const).map((unit) => {
                      const isSelected = customUnit === unit;
                      return (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => setCustomUnit(unit)}
                          className={`relative z-10 flex-1 py-1 text-xs font-bold rounded-xl transition-colors duration-300 ${
                            isSelected ? 'text-black' : 'text-[#666666] hover:text-[#FFFFFF]'
                          }`}
                        >
                          {unit.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              // ── Beautiful Custom Absolute Floating Interval Dropdown ──
              <div className="relative">
                <label className={labelBase}>Interval</label>
                <button
                  type="button"
                  onClick={toggleInterval}
                  className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-1.5 px-2.5 rounded-xl flex items-center justify-between focus:outline-none tracking-wider font-mono"
                >
                  <span>{intervalType.toUpperCase()}</span>
                  <ChevronDown size={14} className={`text-gray-400 mr-1.5 transition-transform duration-300 ${intervalExpanded ? 'rotate-180' : ''}`} />
                </button>

                {intervalExpanded && (
                  <div className="absolute top-[calc(100%+4px)] left-0 right-0 z-50 bg-[#1A1A1A] border border-[#333333] rounded-xl shadow-2xl flex flex-col p-1">
                    {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setIntervalType(opt);
                          setIntervalExpanded(false); // Collapse on select
                        }}
                        className={`w-full py-1.5 px-3 text-left text-xs font-semibold rounded-lg transition-colors ${
                          intervalType === opt 
                            ? 'bg-[#978DAC] text-black font-bold' 
                            : 'text-gray-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {opt.toUpperCase()}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* F. Action Buttons */}
        {saveError && <p className="text-[11px] text-[#FF613D] font-bold mt-1">{saveError}</p>}
        
        <div className="flex gap-2.5 mt-auto"> 
          <button 
            onClick={mode === 'transaction' ? handleSaveTransaction : handleSaveRecurring} 
            disabled={isSaving} 
            className={`flex-1 bg-[#D3F5E4] text-[#1a1a1a] ${btnBase} px-4 disabled:opacity-50`}
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
          {isEdit && (
            <button 
              onClick={mode === 'transaction' ? handleDeleteTransaction : handleDeleteRecurring} 
              disabled={isSaving} 
              className={`px-4 border border-[#555555] text-[#FFFFFF] ${btnBase} hover:bg-[#333333] disabled:opacity-50`}
            >
              Delete
            </button>
          )}
          <button onClick={handleClose} className={`px-4 border border-[#333333] text-[#8B8B8B] ${btnBase} hover:border-[#555555]`}>
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
