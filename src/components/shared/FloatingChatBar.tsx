import { useState, useEffect, useRef, useMemo } from 'react';
import { Send, Sparkles, ChevronUp, ChevronDown } from 'lucide-react';
import { useRefresh, useAppState } from '../../App'; // Imported useAppState
import { formatCurrencyShort } from '../../lib/utils';
import { getIcon } from '../../lib/icons';
import { seedCategories } from '../../data/mockData';

const EDGE_FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-transaction`;

interface ChatMessage {
  id: string;
  text: string;
  transactions: Array<{
    id: string; // Keep track of database ID
    amount: number;
    type: 'Expense' | 'Income' | 'Subscription';
    category: string;
    description: string;
    date: string;
  }>;
}

export default function FloatingChatBar() {
  const { state } = useAppState(); // Retrieve live state to check for deletions
  const { triggerRefresh } = useRefresh();
  // Mobile Keyboard Detection
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.visualViewport) {
        // If the visual viewport height shrinks, the keyboard is active
        setIsKeyboardOpen(window.visualViewport.height < window.innerHeight * 0.85);
      }
    };
    
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => window.visualViewport?.removeEventListener('resize', handleResize);
  }, []);
  const [chatInput, setChatInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isChatExpanded, setIsChatExpanded] = useState(false);

  // Persistent Chat History saved in localStorage (un-deletable)
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const cached = localStorage.getItem('finance_chat_history');
    return cached ? JSON.parse(cached) : [];
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to the bottom of the chat list on new messages
  useEffect(() => {
    if (isChatExpanded) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isChatExpanded]);

  // Handle auto-expanding height of textarea up to 120px
  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const target = e.target;
    setChatInput(target.value);
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
  };

  // Standardizes both regular transactions and recurring payments for clean chat rendering
  const sanitizeChatTx = (tx: any) => {
    const type = tx.type || 'Subscription';
    const description = tx.description || tx.name || 'Transaction';
    
    let category = tx.category || 'Expense';
    if (tx.category_id) {
      category = seedCategories.find(c => c.id === tx.category_id)?.name || 'Subscriptions';
    }

    return {
      id: String(tx.id), // Ensure string ID for robust comparison
      amount: Number(tx.amount || 0),
      type: type as 'Expense' | 'Income' | 'Subscription',
      category,
      description,
      date: tx.date || tx.start_date || new Date().toISOString().slice(0, 10),
    };
  };

  const handleSend = async () => {
    const text = chatInput.trim();
    if (!text || loading) return;

    setLoading(true);
    setError(null);

    try {
      const recentTransactions = [...state.transactions]
        .filter(t => !t.debt_partner)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 24)
        .map(t => ({
          description: t.description,
          category: state.categories.find(c => c.id === t.category_id)?.name || 'Unknown',
          context: state.contexts.find(c => c.id === t.context_id)?.name || 'Personal',
          amount: t.amount,
          type: t.type === 'income' ? 'Income' : 'Expense',
          date: t.date,
          created_at: t.created_at,
          category_manually_set: Boolean(t.category_manually_set),
          context_manually_set: Boolean(t.context_manually_set),
        }));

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

      // Convert parsed response to array
      const parsedArray = Array.isArray(data) ? data : [data];
      const sanitizedArray = parsedArray.map(sanitizeChatTx);

      // Save to chat state
      const newMsg: ChatMessage = {
        id: Math.random().toString(),
        text,
        transactions: sanitizedArray,
      };

      const updatedHistory = [...messages, newMsg];
      setMessages(updatedHistory);
      localStorage.setItem('finance_chat_history', JSON.stringify(updatedHistory));

      triggerRefresh();
      setChatInput('');
      setIsChatExpanded(true); // Open panel to show cards

      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`fixed ${
      isKeyboardOpen ? 'bottom-2' : 'bottom-[86px]'
    } md:bottom-[24px] left-0 right-0 z-40 px-4 max-w-6xl mx-auto flex flex-col items-center`}>
      
      {/* ── SLIDING CHAT HISTORY PANEL ── */}
      {isChatExpanded && (
        <div className="w-full max-h-[300px] bg-[#181818]/95 border border-[#333333] border-b-0 rounded-t-[21px] backdrop-blur-md flex flex-col overflow-hidden shadow-2xl transition-all duration-300">
          {/* Header of Panel (Un-deletable Log Style) */}
          <div className="flex items-center justify-between px-5 py-2.5 bg-[#232323] border-b border-[#333333]">
            <span className="text-[10px] font-bold text-[#8B8B8B] tracking-wider uppercase">Console Logs</span>
            <span className="text-[9px] text-[#8B8B8B]/60 italic">Read-only</span>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            {messages.map((msg) => (
              <div key={msg.id} className="flex flex-col gap-2">
                {/* User Input Bubble */}
                <div className="self-end bg-[#2e2e2e] text-[#FFFFFF] text-[13px] px-4 py-2.5 rounded-2xl rounded-tr-sm max-w-[85%] leading-relaxed border border-[#3c3c3c]">
                  {msg.text}
                </div>

                {/* Parsed Result Database Cards */}
                <div className="flex flex-col gap-2 w-full max-w-[90%]">
                  {msg.transactions.map((tx, idx) => {
                    const isIncome = tx.type === 'Income';
                    
                    // Check if the transaction still exists in the database
                    const exists = tx.type === 'Subscription'
                      ? state.recurringPayments.some(r => String(r.id) === String(tx.id))
                      : state.transactions.some(t => String(t.id) === String(tx.id));

return (
                      <div 
                        key={idx} 
                        // Reduced padding to p-2.5 and rounded corners to [14px]
                        className={`bg-[#232323] border border-[#333333] rounded-[14px] p-2.5 flex items-center justify-between gap-3 shadow-md transition-all duration-300 ${
                          !exists ? 'opacity-40 grayscale' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {/* Sized down the icon wrapper to w-8 h-8 */}
                          <div className="w-8 h-8 rounded-lg bg-[#2e2e2e] flex items-center justify-center shrink-0">
                            <Sparkles size={14} className={!exists ? "text-[#8B8B8B]" : isIncome ? "text-[#CFF4D2]" : "text-[#B2A8D6]"} />
                          </div>
                          <div className="min-w-0 leading-tight">
                            {/* Adjusted text to text-[9.5px] and text-xs */}
                            <div className="text-[9.5px] text-[#8B8B8B] tracking-widest uppercase font-semibold flex items-center gap-1.5">
                              <span>Recorded {tx.type}</span>
                              {!exists && (
                                <span className="text-[8px] px-1.5 py-0.2 rounded bg-[#FF613D]/20 text-[#FF613D] font-bold border border-[#FF613D]/30 normal-case tracking-normal">
                                  Deleted
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-semibold text-[#FFFFFF] mt-0.5 truncate">
                              {tx.description}
                            </div>
                            <div className="text-[10px] text-[#8B8B8B] mt-0.5">
                              {tx.category}
                            </div>
                          </div>
                        </div>
                        <span className={`text-xs font-bold shrink-0 ${
                          !exists ? 'text-[#8B8B8B] line-through' : isIncome ? 'text-[#CFF4D2]' : 'text-[#FFFFFF]'
                        }`}>
                          {isIncome ? '+' : '-'}{formatCurrencyShort(tx.amount)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        </div>
      )}

      {/* ── FLOATING typing BAR ── */}
      <div className={`w-full bg-[#181818]/95 border border-[#333333] shadow-lg flex flex-col p-2.5 backdrop-blur-md transition-all duration-300 ${
        isChatExpanded ? 'rounded-b-[21px] border-t-0' : 'rounded-[21px]'
      }`}>
        
        {/* Error text overlay */}
        {error && (
          <p className="text-[11px] text-[#FF613D] font-bold px-3 pb-2">{error}</p>
        )}

<div className="flex items-end gap-2.5">
          {/* Toggle History Button (Standardized to w-10 h-10) */}
          {messages.length > 0 && (
            <button
              onClick={() => setIsChatExpanded(!isChatExpanded)}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#8B8B8B] hover:text-[#FFFFFF] transition-colors bg-[#232323] border border-[#333333] shrink-0"
              title={isChatExpanded ? "Collapse history" : "Expand history"}
            >
              {isChatExpanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </button>
          )}

          {/* Auto-expanding Textarea (Matched min-h-[40px] to the button heights) */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={chatInput}
            onChange={handleInput}
            onFocus={() => {
              // Smoothly centers the input viewport 150ms after the keyboard slides up
              setTimeout(() => {
                textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 150);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Log your expenses..."
            className="flex-1 resize-none bg-transparent text-[#FFFFFF] text-sm py-2 px-3 focus:outline-none placeholder-[#8B8B8B] min-h-[40px] max-h-[120px] overflow-y-auto leading-relaxed"
            disabled={loading}
          />

          {/* Send Button (Standardized to w-10 h-10 with size 17 icon) */}
          <button
            onClick={handleSend}
            disabled={loading || !chatInput.trim()}
            className="w-10 h-10 rounded-xl bg-transparent hover:opacity-80 disabled:opacity-30 text-[#B2A8D6] transition-all shrink-0 flex items-center justify-center"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-[#B2A8D6] border-t-transparent rounded-full animate-spin" />
            ) : (
              <Send size={19} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}