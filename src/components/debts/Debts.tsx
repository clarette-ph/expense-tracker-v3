import { useState, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import { useAppState } from '../../App';
import { useRefresh } from '../../App';
import type { Transaction } from '../../types';
import { formatCurrencyShort } from '../../lib/utils';
import { getIcon } from '../../lib/icons';
import Modal from '../shared/Modal';
import BrutalistInput from '../shared/BrutalistInput';
import BrutalistSelect from '../shared/BrutalistSelect';
import BrutalistToggle from '../shared/BrutalistToggle';
import { Plus, Check, ChevronDown, Sparkles } from 'lucide-react';

const EDGE_FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-transaction`;

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
);

// ── Debt record derived from transactions ──────────────────────────────────────
interface DebtRecord {
  id: string;
  personName: string;
  amount: number;
  direction: 'owed_to_me' | 'i_owe';
  description: string;
  purpose: string;
  category_id: string;
  context_id: string;
  created_at: string;
  isSettled: boolean;
}

const LENT_RE    = /^lent money to (.+?) for (.+)$/i;
const BORROW_RE  = /^borrowed from (.+?) for (.+)$/i;
const SETTLE_RE  = /(?:received from|repaid)\s+(.+?)(?:\s+for|$)/i;

function parseDebt(t: Transaction): DebtRecord | null {
  const debtPartner = (t as any).debt_partner;

  // If there is no debt partner column populated, this is a standard transaction, not a debt
  if (t.type !== 'expense' || t.amount <= 0 || !debtPartner) {
    return null;
  }

  // Determine direction based on description keywords
  const desc = t.description.toLowerCase();
  let direction: 'owed_to_me' | 'i_owe' = 'owed_to_me';
  
  if (
    desc.includes('borrow') || 
    desc.includes('borrowed') || 
    desc.includes('i owe')
  ) {
    direction = 'i_owe';
  } else if (
    desc.includes('lent') || 
    desc.includes('lend') || 
    desc.includes('owe me')
  ) {
    direction = 'owed_to_me';
  }

  // Extract purpose safely: if description contains "for [purpose]", grab it, otherwise use description
  let purpose = t.description;
  const forMatch = t.description.match(/\s+for\s+(.+)$/i);
  if (forMatch) {
    purpose = forMatch[1].trim();
  }

  return {
    id: t.id,
    personName: debtPartner, // Read the direct database column!
    amount: t.amount,
    direction,
    description: t.description,
    purpose,
    category_id: t.category_id,
    context_id: t.context_id,
    created_at: t.created_at,
    isSettled: false,
  };
}

function settledPerson(description: string): string {
  const m = description.match(SETTLE_RE);
  return m ? m[1].trim().toLowerCase() : '';
}

function useDebtRecords(transactions: Transaction[]): DebtRecord[] {
  return useMemo(() => {
    const settlements = transactions.filter(t => t.type === 'expense' && t.amount < 0);
    const settledNames = new Set(settlements.map(s => settledPerson(s.description)));
    return transactions
      .map(parseDebt)
      .filter((d): d is DebtRecord => d !== null)
      .map(d => ({
        ...d,
        isSettled: settledNames.has(d.personName.toLowerCase()),
      }));
  }, [transactions]);
}

// ── Component ──────────────────────────────────────────────────────────────────
export default function Debts() {
  const { state, dispatch } = useAppState();
  const [catExpanded, setCatExpanded] = useState(false);
  const { triggerRefresh } = useRefresh();

  // Add-debt modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  // Edit-debt modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);

  const [settling, setSettling] = useState<string | null>(null);

  // Shared form state (used for both add and edit)
  const [personName, setPersonName] = useState('');
  const [direction, setDirection] = useState<'owed_to_me' | 'i_owe'>('owed_to_me');
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [categoryId, setCategoryId] = useState(
    () => state.categories.find(c => c.id.startsWith('cat-exp'))?.id ?? ''
  );
  const [contextId, setContextId] = useState(
    () => state.contexts.find(c => c.name === 'Friends')?.id ?? state.contexts[0]?.id ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const debtRecords = useDebtRecords(state.transactions);
  const owedToMe  = debtRecords.filter(d => d.direction === 'owed_to_me' && !d.isSettled);
  const iOwe      = debtRecords.filter(d => d.direction === 'i_owe'      && !d.isSettled);
  const settled   = debtRecords.filter(d => d.isSettled);

  const totalOwedToMe = owedToMe.reduce((s, d) => s + d.amount, 0);
  const totalIOwe     = iOwe.reduce((s, d) => s + d.amount, 0);

  const categoryOptions = useMemo(
    () => state.categories.filter(c => c.id.startsWith('cat-exp')).map(c => ({ value: c.id, label: c.name })),
    [state.categories]
  );
  const contextOptions = useMemo(
    () => state.contexts.map(c => ({ value: c.id, label: c.name })),
    [state.contexts]
  );

  const getCategoryIcon = (id: string) => {
    const cat = state.categories.find(c => c.id === id);
    return cat ? getIcon(cat.icon_name) : getIcon('tag');
  };
  const getCategoryName = (id: string) => state.categories.find(c => c.id === id)?.name ?? 'Unknown';
  const getContextName  = (id: string) => state.contexts.find(c => c.id === id)?.name ?? 'Unknown';

  const resetForm = () => {
    setPersonName(''); setDirection('owed_to_me'); setAmount(''); setPurpose('');
    setCategoryId(state.categories.find(c => c.id.startsWith('cat-exp'))?.id ?? '');
    setContextId(state.contexts.find(c => c.name === 'Friends')?.id ?? state.contexts[0]?.id ?? '');
    setFormError(null);
  };

  const openAddModal = () => { resetForm(); setAddModalOpen(true); };
  const openEditModal = (d: DebtRecord) => {
    setPersonName(d.personName);
    setDirection(d.direction);
    setAmount(String(d.amount));
    setPurpose(d.purpose);
    setCategoryId(d.category_id);
    setContextId(d.context_id);
    setFormError(null);
    setEditingDebt(d);
    setEditModalOpen(true);
  };

  // Save new debt via edge function
  const handleSave = async () => {
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0 || !personName.trim() || !purpose.trim()) {
      setFormError('Please fill in all required fields.');
      return;
    }
    const catName = getCategoryName(categoryId);
    const ctxName = getContextName(contextId);
    const desc = direction === 'owed_to_me'
      ? `Lent money to ${personName.trim()} for ${purpose.trim()}`
      : `Borrowed from ${personName.trim()} for ${purpose.trim()}`;

    setSaving(true);
    setFormError(null);
    try {
 const res = await fetch(EDGE_FN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: desc,
          overrides: { 
            amount: numAmount, 
            type: 'Expense', 
            category: catName, 
            context: ctxName, 
            description: desc,
            debt_partner: personName.trim() // <-- Added this
          },
        }),
      });
      
      if (!res.ok) {
        const d = await res.json();
        setFormError(d?.error ?? 'Failed to save debt.');
        return;
      }
      triggerRefresh();
      setAddModalOpen(false);
      resetForm();
    } catch {
      setFormError('Network error. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Update existing debt via Supabase update
  const handleUpdate = async () => {
    if (!editingDebt) return;
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0 || !personName.trim() || !purpose.trim()) {
      setFormError('Please fill in all required fields.');
      return;
    }
    const catName = getCategoryName(categoryId);
    const ctxName = getContextName(contextId);
    const desc = direction === 'owed_to_me'
      ? `Lent money to ${personName.trim()} for ${purpose.trim()}`
      : `Borrowed from ${personName.trim()} for ${purpose.trim()}`;

    setSaving(true);
    setFormError(null);
    try {
const { error } = await supabase
        .from('parsed_transactions')
        .update({
          amount: numAmount,
          type: 'Expense',
          category: catName,
          context: ctxName,
          description: desc,
          debt_partner: personName.trim(), // <-- Added this
        })
        .eq('id', editingDebt.id);

      if (error) {
        console.error('Supabase update debt error:', error.message);
        setFormError('Failed to update debt.');
        return;
      }
      triggerRefresh();
      setEditModalOpen(false);
      setEditingDebt(null);
      resetForm();
    } catch (err) {
      console.error('Update debt error:', err);
      setFormError('Unexpected error. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Delete debt
  const handleDeleteDebt = async () => {
    if (!editingDebt) return;
    setSaving(true);
    setFormError(null);
    try {
      const { error } = await supabase
        .from('parsed_transactions')
        .delete()
        .eq('id', editingDebt.id);

      if (error) {
        console.error('Supabase delete debt error:', error.message);
        setFormError('Failed to delete debt.');
        return;
      }
      dispatch({ type: 'DELETE_TRANSACTION', id: editingDebt.id });
      setEditModalOpen(false);
      setEditingDebt(null);
      resetForm();
    } catch (err) {
      console.error('Delete debt error:', err);
      setFormError('Unexpected error. Please try again.');
    } finally {
      setSaving(false);
    }
  };

// Settle a debt
  const handleSettle = async (record: DebtRecord) => {
    setSettling(record.id);
    const catName = getCategoryName(record.category_id);
    const ctxName = getContextName(record.context_id);
    const desc = record.direction === 'owed_to_me'
      ? `Debt repayment received from ${record.personName} for ${record.purpose}`
      : `Repaid ${record.personName} for ${record.purpose}`;

    try {
      const res = await fetch(EDGE_FN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: desc,
          overrides: { 
            amount: -record.amount, 
            type: 'Expense', 
            category: catName, 
            context: ctxName, 
            description: desc,
            debt_partner: record.personName // <-- Added here
          },
        }),
      });
      if (res.ok) triggerRefresh();
      else console.error('Settle failed:', await res.json());
    } catch (err) {
      console.error('Settlement error:', err);
    } finally {
      setSettling(null);
    }
  };

  // Undo a debt settlement (Deletes the negative repayment transaction)
  const handleUnsettle = async (record: DebtRecord) => {
    setSettling(record.id);

    // Find the negative settlement transaction matching this person in state.transactions
    const settlementTx = state.transactions.find(
      (t) =>
        t.type === 'expense' &&
        t.amount < 0 &&
        settledPerson(t.description) === record.personName.toLowerCase()
    );

    if (!settlementTx) {
      console.error('Could not find the settlement transaction to undo.');
      setSettling(null);
      return;
    }

    try {
      // Delete the settlement transaction from Supabase
      const { error } = await supabase
        .from('parsed_transactions')
        .delete()
        .eq('id', settlementTx.id);

      if (error) {
        console.error('Supabase delete settlement error:', error.message);
        return;
      }

      // Refresh the UI to reflect that the debt is active again
      triggerRefresh();
    } catch (err) {
      console.error('Unsettlement error:', err);
    } finally {
      setSettling(null);
    }
  };

  const btnBase = 'font-medium tracking-normal uppercase text-xs py-2 rounded-xl transition-all';

  const renderDebtRow = (d: DebtRecord, isSettled: boolean) => {
    const Icon = getCategoryIcon(d.category_id);
    const isOwedToMe = d.direction === 'owed_to_me';
    const isSettlingThis = settling === d.id;
    return (
      <div
        key={d.id}
        className={`flex items-center gap-3 px-5 py-3.5 ${isSettled ? 'opacity-45' : ''}`}
      >
        <button
          onClick={() => !isSettled && openEditModal(d)}
          disabled={isSettled}
          className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:cursor-default"
        >
          <div className="w-10 h-10 rounded-xl bg-[#2e2e2e] flex items-center justify-center shrink-0">
            <Icon size={16} className="text-[#8B8B8B]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className={`text-sm font-semibold text-[#FFFFFF] ${isSettled ? 'line-through' : ''}`}>{d.personName}</div>
            <div className={`text-[11px] text-[#8B8B8B] tracking-wider uppercase ${isSettled ? 'line-through' : ''}`}>
              {getCategoryName(d.category_id)} · {getContextName(d.context_id)}
            </div>
            {d.purpose && (
              <div className={`text-[11px] text-[#8B8B8B] mt-0.5 ${isSettled ? 'line-through' : ''}`}>{d.purpose}</div>
            )}
          </div>
        </button>
        <div className={`text-sm font-bold shrink-0 mr-2 ${
          isSettled ? 'text-[#8B8B8B]' : isOwedToMe ? 'text-[#CFF4D2]' : 'text-[#B0A3CB]'
        }`}>
          {formatCurrencyShort(d.amount)}
        </div>
        {!isSettled && (
          <button
            onClick={() => handleSettle(d)}
            disabled={isSettlingThis}
            className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-opacity hover:opacity-80 disabled:opacity-40 ${
              isOwedToMe ? 'bg-[#D3F5E4]' : 'bg-[#B2A8D6]'
            }`}
          >
            <Check size={15} className="text-[#1a1a1a]" />
          </button>
        )}
       {isSettled && (
          <button
            onClick={() => handleUnsettle(d)}
            disabled={isSettlingThis}
            className="shrink-0 w-9 h-9 rounded-xl flex items-center justify-center bg-[#333333] transition-all hover:bg-[#FF613D]/20 hover:border-[#FF613D] group border border-transparent disabled:opacity-40"
            title="Undo settlement"
          >
            <Check size={15} className="text-[#8B8B8B] group-hover:hidden" />
            <span className="hidden group-hover:inline text-[9px] font-bold text-[#FF613D] uppercase">Undo</span>
          </button>
        )}
      </div>
    );
  };

const labelBase = "text-xs font-semibold text-[#666666] tracking-wider uppercase block mb-1.5"; // Standardized labels

  const debtFormFields = (
    <div className="flex flex-col gap-3 -mt-1.5"> {/* Compact gap-3 & shifted top margin */}
      
      {/* Row 1: Person's Name (Full Width) */}
      <div>
        <label className={labelBase}>Person's Name</label>
        <input 
          type="text" 
          value={personName} 
          onChange={(e) => setPersonName(e.target.value)} 
          placeholder="Who owes or is owed?" 
          className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] font-mono"
        />
      </div>

      {/* Row 2: Amount & Purpose Side-by-Side (Compact) */}
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-1">
          <label className={labelBase}>Amount</label>
          <input 
            type="number" 
            value={amount} 
            onChange={(e) => setAmount(e.target.value)} 
            placeholder="0" 
            className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] font-mono"
          />
        </div>
        <div className="col-span-2">
          <label className={labelBase}>Purpose</label>
          <input 
            type="text" 
            value={purpose} 
            onChange={(e) => setPurpose(e.target.value)} 
            placeholder="e.g. concert ticket, lunch" 
            className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-1.5 px-2.5 rounded-xl focus:outline-none focus:border-[#978DAC] font-mono"
          />
        </div>
      </div>

      {/* Direction Toggle (Customized active colors to match your summary cards!) */}
      <BrutalistToggle 
        label="Direction" 
        checked={direction === 'i_owe'} 
        onChange={v => setDirection(v ? 'i_owe' : 'owed_to_me')} 
        options={['OWED TO ME', 'I OWE']} 
        activeColors={['bg-[#D3F5E4]', 'bg-[#B2A8D6]']} // Left (Owed to me): Mint, Right (I owe): Purple
      />

      {/* 2-Column Category Dropdown (Clean, auto-collapsing, borderless uppercase list) */}
      <div className="relative">
        <label className={labelBase}>Category</label>
        {/* Main Accordion Trigger Button */}
        <button
          type="button"
          onClick={() => setCatExpanded(!catExpanded)}
          className="w-full bg-[#1A1A1A] border border-[#333333] text-white text-xs py-2 px-3 rounded-xl flex items-center justify-between focus:outline-none"
        >
          <div className="flex items-center gap-2">
            {categoryId ? (
              (() => {
                const activeCat = state.categories.find(c => c.id === categoryId);
                const ActiveIcon = activeCat ? getIcon(activeCat.icon_name) : null;
                return ActiveIcon ? <ActiveIcon size={14} className="text-white" /> : null;
              })()
            ) : null}
            {/* Monospace and uppercase selected category title */}
            <span className={`font-mono tracking-wider uppercase ${categoryId ? "text-white font-bold" : "text-gray-400 font-medium"}`}>
              {categoryId ? state.categories.find(c => c.id === categoryId)?.name : "Select Category..."}
            </span>
          </div>
          {/* Chevron shifted away from the right border slightly */}
          <ChevronDown size={14} className={`text-gray-400 mr-2 transition-transform duration-300 ${catExpanded ? 'rotate-180' : ''}`} />
        </button>

        {/* Simple Dropdown list directly below the button */}
        {catExpanded && (
          <>
            {/* Invisible backdrop - clicking outside closes the selector */}
            <div className="fixed inset-0 z-40" onClick={() => setCatExpanded(false)} />
            
            <div className="absolute top-[calc(100%+4px)] left-0 right-0 z-50 p-1.5 bg-[#1A1A1A] border border-[#333333] tracking-wider rounded-xl shadow-2xl">
              <div className="grid grid-cols-2 gap-1 max-h-[160px] overflow-y-auto scrollbar-none">
                {state.categories
                  .filter(c => c.id.startsWith('cat-exp'))
                  .map((cat) => {
                    const Icon = getIcon(cat.icon_name);
                    const isSelected = categoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setCategoryId(cat.id);
                          setCatExpanded(false); // Auto-collapse on selection!
                        }}
                        // Borderless unselected buttons, turns to synced purple on selected, monospace uppercase text
                        className={`group flex items-center gap-2 px-3 py-1.5 text-left text-xs font-mono tracking-wider uppercase rounded-lg transition-colors justify-start ${
                          isSelected 
                            ? 'border-[#978DAC] bg-[#978DAC] text-black font-semibold'
                            : 'border-transparent bg-[#1e1e1e] text-gray-400 hover:bg-white/5' // Removed border-333333 on unselected
                        }`}
                      >
                        {/* Synced icon color to turn white on hover */}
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

      {/* Horizontal Context Pills (Monospace, uppercase, locked border, hover light gray bg) */}
      <div>
        <label className={labelBase}>Context</label>
        <div className="flex flex-wrap gap-1">
          {state.contexts.map((ctx) => {
            const isSelected = contextId === ctx.id;
            return (
              <button
                key={ctx.id}
                type="button"
                onClick={() => setContextId(ctx.id)}
                // Added uppercase and removed hover:border-gray-500 to lock the border color
                className={`px-3 py-1.5 rounded-xl tracking-wider text-xs font-mono uppercase border border-[#333333] transition-all ${
                  isSelected 
                    ? 'bg-[#D3DFD4] text-black border-[#D3DFD4] font-bold' 
                    : 'bg-[#1A1A1A] text-gray-400 hover:bg-white/5' // Border color stays #333333 on hover
                }`}
              >
                {ctx.name}
              </button>
            );
          })}
        </div>
      </div>

      {formError && <p className="text-[11px] text-[#FF613D] font-bold mt-1">{formError}</p>}
    </div>
  );

return (
  <div className="flex flex-col gap-4 pb-28 pt-1 md:pb-10 md:max-w-6xl md:mx-auto md:w-full">
      {/* Header */}
      <div className="flex items-center justify-between pb-1">
        <h1 className="text-[26px] font-bold tracking-tight text-[#FFFFFF] leading-tight">Debts</h1>
        <button
          onClick={openAddModal}
          className="flex items-center gap-2 bg-[#D3F5E4] text-[#1a1a1a] font-bold rounded-[14px] px-4 py-2 text-sm hover:opacity-90 transition-opacity"
        >
          <Plus size={14} /> Add
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-[#D3F5E4] rounded-[21px] p-[18px]">
          <div className="text-[10px] font-bold text-[#1a1a1a]/60 tracking-widest uppercase mb-2">Total Owed To Me</div>
          <div className="text-2xl font-bold text-[#1a1a1a] tracking-tight">{formatCurrencyShort(totalOwedToMe)}</div>
        </div>
        <div className="bg-[#B2A8D6] rounded-[21px] p-[18px]">
          <div className="text-[10px] font-bold text-[#1a1a1a]/60 tracking-widest uppercase mb-2">Total I Owe</div>
          <div className="text-2xl font-bold text-[#1a1a1a] tracking-tight">{formatCurrencyShort(totalIOwe)}</div>
        </div>
      </div>

      {/* Owed to Me */}
      <div className="bg-[#232323] rounded-[21px] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#333333]">
          <span className="text-[11px] font-semibold text-[#8B8B8B] tracking-widest uppercase">Owed To Me</span>
        </div>
        {owedToMe.map((d, i) => (
          <div key={d.id}>
            {renderDebtRow(d, false)}
            {i < owedToMe.length - 1 && <div className="border-t border-[#333333] mx-4" />}
          </div>
        ))}
        {owedToMe.length === 0 && (
          <div className="px-5 py-6 text-center text-sm text-[#8B8B8B]">No debts owed to you</div>
        )}
      </div>

      {/* I Owe */}
      <div className="bg-[#232323] rounded-[21px] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#333333]">
          <span className="text-[11px] font-semibold text-[#8B8B8B] tracking-widest uppercase">I Owe</span>
        </div>
        {iOwe.map((d, i) => (
          <div key={d.id}>
            {renderDebtRow(d, false)}
            {i < iOwe.length - 1 && <div className="border-t border-[#333333] mx-4" />}
          </div>
        ))}
        {iOwe.length === 0 && (
          <div className="px-5 py-6 text-center text-sm text-[#8B8B8B]">No debts you owe</div>
        )}
      </div>

      {/* Settled */}
      {settled.length > 0 && (
        <div>
          <div className="px-1 py-2 mb-1">
            <span className="text-[11px] font-semibold text-[#8B8B8B] tracking-widest uppercase">Settled</span>
          </div>
          <div className="flex flex-col">
            {settled.map((d, i) => (
              <div key={d.id}>
                {renderDebtRow(d, true)}
                {i < settled.length - 1 && <div className="border-t border-[#333333] mx-4" />}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Debt Modal */}
      <Modal isOpen={addModalOpen} onClose={() => { setAddModalOpen(false); resetForm(); }} title="Add Debt">
        <div className="flex flex-col justify-between h-[420px] -mt-1.5 relative"> {/* Fixed height wrapper */}
          {debtFormFields}
          <div className="flex gap-3 mt-auto"> {/* mt-auto locks buttons to bottom */}
            <button onClick={handleSave} disabled={saving} className={`flex-1 bg-[#D3F5E4] text-[#1a1a1a] ${btnBase} px-4 disabled:opacity-50`}>
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button onClick={() => { setAddModalOpen(false); resetForm(); }} className={`px-4 border border-[#333333] text-[#8B8B8B] ${btnBase} hover:border-[#555555]`}>
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Debt Modal */}
      <Modal isOpen={editModalOpen} onClose={() => { setEditModalOpen(false); setEditingDebt(null); resetForm(); }} title="Edit Debt">
        <div className="flex flex-col justify-between h-[420px] -mt-1.5 relative"> {/* Fixed height wrapper */}
          {debtFormFields}
          <div className="flex gap-3 mt-auto"> {/* mt-auto locks buttons to bottom */}
            <button onClick={handleUpdate} disabled={saving} className={`flex-1 bg-[#D3F5E4] text-[#1a1a1a] ${btnBase} px-4 disabled:opacity-50`}>
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button onClick={handleDeleteDebt} disabled={saving} className={`px-4 border border-[#555555] text-[#FFFFFF] ${btnBase} hover:bg-[#333333] disabled:opacity-50`}>
              Delete
            </button>
            <button onClick={() => { setEditModalOpen(false); setEditingDebt(null); resetForm(); }} className={`px-4 border border-[#333333] text-[#8B8B8B] ${btnBase} hover:border-[#555555]`}>
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
