import { useState, useEffect, useRef } from 'react';
import { Send, Sparkles, ChevronUp, ChevronDown } from 'lucide-react';
import { useRefresh, useAppState } from '../../App';
import { formatCurrencyShort } from '../../lib/utils';
import { seedCategories } from '../../data/mockData';

const EDGE_FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-transaction`;

interface ChatMessage {
  id: string;
  text: string;
  transactions: Array<{
    id: string;
    amount: number;
    type: 'Expense' | 'Income' | 'Subscription';
    category: string;
    description: string;
    date: string;
  }>;
}


const CHAT_HISTORY_KEY = 'finance_chat_history';
const MAX_CHAT_MESSAGES = 50;

function readChatHistory(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(CHAT_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      window.localStorage.removeItem(CHAT_HISTORY_KEY);
      return [];
    }

    // Ignore malformed entries rather than allowing corrupt storage to crash rendering.
    return parsed
      .filter((item): item is ChatMessage =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.text === 'string' &&
        Array.isArray(item.transactions)
      )
      .slice(-MAX_CHAT_MESSAGES);
  } catch {
    // Storage may be blocked, full, or contain malformed JSON. The chat should still work.
    return [];
  }
}

function persistChatHistory(history: ChatMessage[]): void {
  try {
    window.localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(history.slice(-MAX_CHAT_MESSAGES)));
  } catch {
    // Chat history is only a convenience; a storage failure must not make a saved
    // transaction look like a failed request or encourage the user to submit twice.
  }
}

export default function FloatingChatBar() {
  const { state } = useAppState();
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

  // Keep a bounded, best-effort local history. Database transactions remain the source of truth.
  const [messages, setMessages] = useState<ChatMessage[]>(readChatHistory);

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

      const updatedHistory = [...messages, newMsg].slice(-MAX_CHAT_MESSAGES);
      setMessages(updatedHistory);
      persistChatHistory(updatedHistory);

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
        <div className="w-full max-h-[300px] bg-canvas/95 border border-line border-b-0 rounded-t-[21px] backdrop-blur-md flex flex-col overflow-hidden shadow-2xl transition-all duration-300">
          {/* Header of Panel (Un-deletable Log Style) */}
          <div className="flex items-center justify-between px-5 py-2.5 bg-surface border-b border-line">
            <span className="text-label font-bold text-muted tracking-wider uppercase">Console Logs</span>
            <span className="text-tiny text-muted/60 italic">Read-only</span>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            {messages.map((msg) => (
              <div key={msg.id} className="flex flex-col gap-2">
                {/* User Input Bubble */}
                <div className="self-end bg-surface-soft text-ink text-body px-4 py-2.5 rounded-2xl rounded-tr-sm max-w-[85%] leading-relaxed border border-chat-line">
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
                        className={`bg-surface border border-line rounded-control p-2.5 flex items-center justify-between gap-3 shadow-md transition-all duration-300 ${
                          !exists ? 'opacity-40 grayscale' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {/* Sized down the icon wrapper to w-8 h-8 */}
                          <div className="w-8 h-8 rounded-lg bg-surface-soft flex items-center justify-center shrink-0">
                            <Sparkles size={14} className={!exists ? "text-muted" : isIncome ? "text-accent-mint-text" : "text-accent-purple"} />
                          </div>
                          <div className="min-w-0 leading-tight">
                            {/* Adjusted text to text-tiny and text-small */}
                            <div className="text-tiny text-muted tracking-widest uppercase font-semibold flex items-center gap-1.5">
                              <span>Recorded {tx.type}</span>
                              {!exists && (
                                <span className="text-micro px-1.5 py-0.2 rounded bg-accent-red/20 text-accent-red font-bold border border-accent-red/30 normal-case tracking-normal">
                                  Deleted
                                </span>
                              )}
                            </div>
                            <div className="text-small font-semibold text-ink mt-0.5 truncate">
                              {tx.description}
                            </div>
                            <div className="text-label text-muted mt-0.5">
                              {tx.category}
                            </div>
                          </div>
                        </div>
                        <span className={`text-small font-bold shrink-0 ${
                          !exists ? 'text-muted line-through' : isIncome ? 'text-accent-mint-text' : 'text-ink'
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
      <div className={`w-full bg-canvas/95 border border-line shadow-lg flex flex-col p-2.5 backdrop-blur-md transition-all duration-300 ${
        isChatExpanded ? 'rounded-b-[21px] border-t-0' : 'rounded-card'
      }`}>
        
        {/* Error text overlay */}
        {error && (
          <p className="text-meta text-accent-red font-bold px-3 pb-2">{error}</p>
        )}

<div className="flex items-end gap-2.5">
          {/* Toggle History Button (Standardized to w-10 h-10) */}
          {messages.length > 0 && (
            <button
              onClick={() => setIsChatExpanded(!isChatExpanded)}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-muted hover:text-ink transition-colors bg-surface border border-line shrink-0"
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
            className="flex-1 resize-none bg-transparent text-ink text-body-lg py-2 px-3 focus:outline-none placeholder:text-muted min-h-[40px] max-h-[120px] overflow-y-auto leading-relaxed"
            disabled={loading}
          />

          {/* Send Button (Standardized to w-10 h-10 with size 17 icon) */}
          <button
            onClick={handleSend}
            disabled={loading || !chatInput.trim()}
            className="w-10 h-10 rounded-xl bg-transparent hover:opacity-80 disabled:opacity-30 text-accent-purple transition-all shrink-0 flex items-center justify-center"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-accent-purple border-t-transparent rounded-full animate-spin" />
            ) : (
              <Send size={19} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}