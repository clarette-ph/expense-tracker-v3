import { useState } from 'react';
import { useAppState } from '../../App';
import { Category, Context } from '../../types';
import { getIcon, iconMap } from '../../lib/icons';
import { X } from 'lucide-react';
import Modal from '../shared/Modal';

export default function Settings() {
  const { state, dispatch } = useAppState();
  const [expCatName, setExpCatName] = useState('');
  const [expCatIcon, setExpCatIcon] = useState('');
  const [incCatName, setIncCatName] = useState('');
  const [incCatIcon, setIncCatIcon] = useState('');
  const [ctxName, setCtxName] = useState('');
  const [ctxIcon, setCtxIcon] = useState('');
  const [iconPickerMode, setIconPickerMode] = useState<'expense' | 'income' | 'context' | null>(null);

  const availableIcons = Object.keys(iconMap);

  const incomeCategories = state.categories.filter(c => c.id.startsWith('cat-income-'));
  const expenseCategories = state.categories.filter(c => c.id.startsWith('cat-exp-'));

  const handleAddExpenseCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expCatName.trim() || !expCatIcon.trim()) return;
    const payload: Category = {
      id: `cat-exp-${Date.now()}`,
      name: expCatName.trim(),
      icon_name: expCatIcon.trim(),
      color: '#D45848',
      is_custom: true,
    };
    dispatch({ type: 'ADD_CATEGORY', payload });
    setExpCatName('');
    setExpCatIcon('');
  };

  const handleAddIncomeCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incCatName.trim() || !incCatIcon.trim()) return;
    const payload: Category = {
      id: `cat-income-${Date.now()}`,
      name: incCatName.trim(),
      icon_name: incCatIcon.trim(),
      color: '#D4B840',
      is_custom: true,
    };
    dispatch({ type: 'ADD_CATEGORY', payload });
    setIncCatName('');
    setIncCatIcon('');
  };

  const handleDeleteCategory = (id: string) => {
    dispatch({ type: 'DELETE_CATEGORY', id });
  };

  const handleAddContext = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctxName.trim() || !ctxIcon.trim()) return;
    const payload: Context = {
      id: `ctx-${Date.now()}`,
      name: ctxName.trim(),
      icon_name: ctxIcon.trim(),
      color: '#D3DFD4',
      is_custom: true,
    };
    dispatch({ type: 'ADD_CONTEXT', payload });
    setCtxName('');
    setCtxIcon('');
  };

  const handleDeleteContext = (id: string) => {
    dispatch({ type: 'DELETE_CONTEXT', id });
  };

  const handleSelectIcon = (iconName: string) => {
    if (iconPickerMode === 'expense') {
      setExpCatIcon(iconName);
    } else if (iconPickerMode === 'income') {
      setIncCatIcon(iconName);
    } else if (iconPickerMode === 'context') {
      setCtxIcon(iconName);
    }
    setIconPickerMode(null);
  };

  const renderCategoryList = (cats: Category[]) => (
    <div className="flex flex-col gap-0">
      {cats.map((c, i) => {
        const Icon = getIcon(c.icon_name);
        return (
          <div
            key={c.id}
            className={`flex items-center justify-between px-3 py-3 ${i !== 0 ? 'border-t border-[#333333]' : ''}`}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[#222222]">
                <Icon size={15} className="text-[#FFFFFF]" />
              </div>
              <span className="text-sm font-medium text-[#FFFFFF]">{c.name}</span>
            </div>
            {c.is_custom && (
              <button
                onClick={() => handleDeleteCategory(c.id)}
                className="text-[#666666] hover:text-[#D45848] transition-colors px-2 rounded-lg hover:bg-[#222222]"
                aria-label="Delete"
              >
                <X size={16} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF] mb-2">Settings</h1>

      {/* Expense Categories */}
      <div className="bg-[#1A1A1A] rounded-3xl p-5">
        <div className="text-xs font-medium text-[#666666] tracking-widest uppercase mb-4">Expense Categories</div>
        {renderCategoryList(expenseCategories)}
        <form onSubmit={handleAddExpenseCategory} className="mt-4 flex flex-wrap gap-3 border-t border-[#333333] pt-4">
          <input
            type="text"
            value={expCatName}
            onChange={e => setExpCatName(e.target.value)}
            placeholder="Category name"
            className="bg-[#222222] border border-[#333333] rounded-2xl px-3 py-2 text-sm text-[#FFFFFF] font-mono outline-none focus:border-[#D45848] placeholder:text-[#666666] flex-1 min-w-[120px]"
          />
          <button
            type="button"
            onClick={() => setIconPickerMode('expense')}
            className="bg-[#222222] border border-[#333333] rounded-2xl px-3 py-2 text-sm text-[#666666] font-mono outline-none focus:border-[#D45848] min-w-[100px]"
          >
            {expCatIcon ? <span className="text-[#FFFFFF]">{expCatIcon}</span> : 'Select Icon'}
          </button>
          <button
            type="submit"
            className="bg-[#D4B840] text-[#000000] font-semibold text-xs rounded-2xl px-4 py-2 hover:opacity-90 transition-opacity tracking-wider uppercase"
          >
            Add
          </button>
        </form>
      </div>

      {/* Income Categories */}
      <div className="bg-[#1A1A1A] rounded-3xl p-5">
        <div className="text-xs font-medium text-[#666666] tracking-widest uppercase mb-4">Income Categories</div>
        {renderCategoryList(incomeCategories)}
        <form onSubmit={handleAddIncomeCategory} className="mt-4 flex flex-wrap gap-3 border-t border-[#333333] pt-4">
          <input
            type="text"
            value={incCatName}
            onChange={e => setIncCatName(e.target.value)}
            placeholder="Category name"
            className="bg-[#222222] border border-[#333333] rounded-2xl px-3 py-2 text-sm text-[#FFFFFF] font-mono outline-none focus:border-[#D4B840] placeholder:text-[#666666] flex-1 min-w-[120px]"
          />
          <button
            type="button"
            onClick={() => setIconPickerMode('income')}
            className="bg-[#222222] border border-[#333333] rounded-2xl px-3 py-2 text-sm text-[#666666] font-mono outline-none focus:border-[#D4B840] min-w-[100px]"
          >
            {incCatIcon ? <span className="text-[#FFFFFF]">{incCatIcon}</span> : 'Select Icon'}
          </button>
          <button
            type="submit"
            className="bg-[#D4B840] text-[#000000] font-semibold text-xs rounded-2xl px-4 py-2 hover:opacity-90 transition-opacity tracking-wider uppercase"
          >
            Add
          </button>
        </form>
      </div>

      {/* Contexts Section */}
      <div className="bg-[#1A1A1A] rounded-3xl p-5">
        <div className="text-xs font-medium text-[#666666] tracking-widest uppercase mb-4">Contexts</div>
        <div className="flex flex-col gap-0">
          {state.contexts.map((c, i) => {
            const Icon = getIcon(c.icon_name);
            return (
              <div
                key={c.id}
                className={`flex items-center justify-between px-3 py-3 ${i !== 0 ? 'border-t border-[#333333]' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[#222222]">
                    <Icon size={15} className="text-[#FFFFFF]" />
                  </div>
                  <span className="text-sm font-medium text-[#FFFFFF]">{c.name}</span>
                </div>
                {c.is_custom && (
                  <button
                    onClick={() => handleDeleteContext(c.id)}
                    className="text-[#666666] hover:text-[#D45848] transition-colors px-2 rounded-lg hover:bg-[#222222]"
                    aria-label="Delete"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <form onSubmit={handleAddContext} className="mt-4 flex flex-wrap gap-3 border-t border-[#333333] pt-4">
          <input
            type="text"
            value={ctxName}
            onChange={e => setCtxName(e.target.value)}
            placeholder="Context name"
            className="bg-[#222222] border border-[#333333] rounded-2xl px-3 py-2 text-sm text-[#FFFFFF] font-mono outline-none focus:border-[#D3DFD4] placeholder:text-[#666666] flex-1 min-w-[120px]"
          />
          <button
            type="button"
            onClick={() => setIconPickerMode('context')}
            className="bg-[#222222] border border-[#333333] rounded-2xl px-3 py-2 text-sm text-[#666666] font-mono outline-none focus:border-[#D3DFD4] min-w-[100px]"
          >
            {ctxIcon ? <span className="text-[#FFFFFF]">{ctxIcon}</span> : 'Select Icon'}
          </button>
          <button
            type="submit"
            className="bg-[#D4B840] text-[#000000] font-semibold text-xs rounded-2xl px-4 py-2 hover:opacity-90 transition-opacity tracking-wider uppercase"
          >
            Add
          </button>
        </form>
      </div>

      {/* Icon Picker Modal */}
      <Modal
        isOpen={!!iconPickerMode}
        onClose={() => setIconPickerMode(null)}
        title="Select Icon"
      >
        <div className="grid grid-cols-7 gap-2">
          {availableIcons.map((name) => {
            const Icon = getIcon(name);
            const isSelected =
              iconPickerMode === 'expense' ? expCatIcon === name :
              iconPickerMode === 'income' ? incCatIcon === name :
              ctxIcon === name;
            return (
              <button
                key={name}
                onClick={() => handleSelectIcon(name)}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                  isSelected
                    ? 'bg-[#D4B840] text-[#000000]'
                    : 'bg-[#222222] text-[#FFFFFF] hover:bg-[#333333]'
                }`}
                title={name}
              >
                <Icon size={18} />
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
