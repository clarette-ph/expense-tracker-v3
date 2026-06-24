import { useState, useRef } from 'react';
import { useRefresh } from '../../App';
import { useAppState } from '../../App';
import { Sparkles, Send, Loader2 } from 'lucide-react';

const EDGE_FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-transaction`;

export default function FloatingChatBar() {
  const { triggerRefresh } = useRefresh();
  const { state } = useAppState();
  const [chatInput, setChatInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showToast, setShowToast] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fireToast = () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setShowToast(true);
    toastTimer.current = setTimeout(() => setShowToast(false), 3000);
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || loading) return;

    setLoading(true);
    setError(null);

    // Pass recent transactions as context for better AI categorization
    const recentTransactions = state.transactions.slice(0, 30).map(t => {
      const cat = state.categories.find(c => c.id === t.category_id);
      const ctx = state.contexts.find(c => c.id === t.context_id);
      return {
        description: t.description,
        category: cat?.name ?? '',
        amount: t.amount,
        type: t.type === 'income' ? 'Income' : 'Expense',
      };
    });

    try {
      const res = await fetch(EDGE_FN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, recentTransactions }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? 'Could not parse. Please rephrase.');
        return;
      }
      triggerRefresh();
      fireToast();
      setChatInput('');
      setError(null);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Toast — sits above the fixed bar */}
      {showToast && (
        <div className="fixed bottom-[104px] left-1/2 -translate-x-1/2 z-50 pointer-events-none md:bottom-[72px]">
          <div className="flex items-center gap-2 bg-[#1a2e1f] border border-[#2a5c35] text-[#CFF4D2] text-[13px] font-medium px-4 py-2.5 rounded-xl shadow-lg">
            <div className="w-1.5 h-1.5 rounded-full bg-[#CFF4D2] shrink-0" />
            Transaction logged!
          </div>
        </div>
      )}

      <div className="fixed bottom-20 left-0 right-0 z-30 px-4 md:bottom-4 md:px-8">
        <div className="max-w-6xl mx-auto">
          {error && (
            <p className="mb-2 text-[12.5px] text-[#FF613D] px-1">{error}</p>
          )}

          <form
            onSubmit={handleChatSubmit}
            className="flex items-center gap-3 rounded-xl bg-[#232323] border border-[#333333] px-5 py-3"
          >
            <Sparkles size={18} className="text-[#B2A8D6] shrink-0" />
            <input
              type="text"
              value={chatInput}
              onChange={(e) => { setChatInput(e.target.value); if (error) setError(null); }}
              placeholder="Log your expense..."
              disabled={loading}
              className="flex-1 bg-transparent text-white text-sm outline-none placeholder:text-[#555555] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || !chatInput.trim()}
              className="shrink-0 text-[#B2A8D6] hover:text-[#FFFFFF] transition-colors disabled:opacity-40"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
