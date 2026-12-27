import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Package,
  Plug,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamChatMessage } from './api';
import { AuthModal } from './components/AuthModal';
import { CatalogView } from './components/CatalogView';
import { GroupOrderModal } from './components/GroupOrderModal';
import { McpModal } from './components/McpModal';
import { OrderTrackerCard } from './components/OrderTrackerCard';
import { ToolTracePanel } from './components/ToolTracePanel';
import type { CartSummary, ChatMessage, Order, PendingConfirmation, ToolTrace, User, UsualPreference } from './types';

function formatMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((seg, j) => {
      if (seg.startsWith('**') && seg.endsWith('**')) {
        return <strong key={j} className="font-semibold text-slate-900">{seg.slice(2, -2)}</strong>;
      }
      if (seg.startsWith('`') && seg.endsWith('`')) {
        return <code key={j} className="px-1 py-0.5 rounded bg-slate-100 text-[11px] font-mono text-slate-800">{seg.slice(1, -1)}</code>;
      }
      return <span key={j}>{seg}</span>;
    });
    return (
      <div key={i} className={line.startsWith('- ') ? 'pl-2' : i > 0 ? 'mt-1' : ''}>
        {parts}
      </div>
    );
  });
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTab] = useState<'chat' | 'explore' | 'orders'>('chat');
  const [showProfile, setShowProfile] = useState(false);
  const [showMcp, setShowMcp] = useState(false);
  const [showGroup, setShowGroup] = useState(false);
  const [groupCodeParam, setGroupCodeParam] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveTraces, setLiveTraces] = useState<ToolTrace[]>([]);
  const [liveReply, setLiveReply] = useState('');
  const [agentProvider, setAgentProvider] = useState('local-genie');

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [pendingConf, setPendingConf] = useState<PendingConfirmation | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [timeSlot, setTimeSlot] = useState('Dinner');
  const [prompts, setPrompts] = useState<string[]>([]);
  const [usual, setUsual] = useState<UsualPreference | null>(null);
  const [cartError, setCartError] = useState('');

  // Bonus: Voice ordering (Speech In / Out)
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const streamsRef = useRef<Map<string, EventSource>>(new Map());

  const loadWorkspace = async () => {
    const [prof, cartRes, ordRes, histRes, sugRes, healthRes] = await Promise.all([
      api.getProfile(),
      api.getCart(),
      api.listOrders(),
      api.getChatHistory(),
      api.getSuggestions(),
      api.health(),
    ]);
    setUser(prof.user);
    setUsual(prof.usual);
    setCart(cartRes);
    setOrders(ordRes.orders);
    setMessages(histRes.messages);
    setTimeSlot(sugRes.time_slot);
    setPrompts(sugRes.prompts);
    setAgentProvider(healthRes.agent_provider);

    const lastConf = [...histRes.messages].reverse().find((m) => m.pending_confirmation)?.pending_confirmation;
    if (lastConf && new Date(lastConf.expires_at).getTime() > Date.now()) {
      setPendingConf(lastConf);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gc = params.get('group');
    if (gc) {
      setGroupCodeParam(gc);
      setShowGroup(true);
    }
    const token = getStoredToken();
    if (!token) {
      setAuthReady(true);
      return;
    }
    loadWorkspace()
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setAuthReady(true));
  }, []);

  // G3: Subscribe to SSE updates for active orders
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    for (const o of orders) {
      if (['DELIVERED', 'CANCELLED'].includes(o.status)) {
        const existing = streamsRef.current.get(o.order_id);
        if (existing) {
          existing.close();
          streamsRef.current.delete(o.order_id);
        }
        continue;
      }
      if (!streamsRef.current.has(o.order_id)) {
        const es = new EventSource(`/api/orders/${o.order_id}/stream?token=${encodeURIComponent(token)}`);
        es.onmessage = (evt) => {
          try {
            const updated = JSON.parse(evt.data) as Order;
            setOrders((prev) => prev.map((x) => (x.order_id === updated.order_id ? updated : x)));
          } catch {
            // ignore
          }
        };
        streamsRef.current.set(o.order_id, es);
      }
    }
  }, [orders]);

  useEffect(() => {
    return () => {
      streamsRef.current.forEach((es) => es.close());
      streamsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveReply, liveTraces]);

  const speak = (text: string) => {
    if (!speakReplies || !('speechSynthesis' in window)) return;
    const clean = text.replace(/[*`#]/g, '').slice(0, 320);
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRecognition = (window as unknown as Record<string, new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void }>).SpeechRecognition ||
      (window as unknown as Record<string, new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void }>).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Voice input requires a Chromium/Edge browser supporting Web Speech API.');
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setInput(transcript);
      sendMessage(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || streaming) return;
    setInput('');
    setStreaming(true);
    setLiveTraces([]);
    setLiveReply('');
    setCartError('');
    setMessages((prev) => [...prev, { role: 'user', content, timestamp: new Date().toISOString() }]);

    let replyAcc = '';
    const traceAcc: ToolTrace[] = [];

    await streamChatMessage(content, {
      onToolCall: () => {},
      onToolResult: (trace) => {
        traceAcc.push(trace);
        setLiveTraces([...traceAcc]);
      },
      onDelta: (chunk) => {
        replyAcc += chunk;
        setLiveReply(replyAcc);
      },
      onCartUpdate: (c) => setCart(c),
      onConfirmation: (conf) => setPendingConf(conf),
      onOrderCreated: (order) => {
        setOrders((prev) => [order, ...prev]);
        setPendingConf(null);
        api.getProfile().then((p) => setUsual(p.usual)).catch(() => {});
      },
      onDone: (payload) => {
        const finalReply = payload.reply || replyAcc;
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: finalReply,
            timestamp: new Date().toISOString(),
            tool_traces: payload.tool_traces || traceAcc,
            pending_confirmation: payload.pending_confirmation,
            order_id: payload.order_id,
          },
        ]);
        if (payload.pending_confirmation) setPendingConf(payload.pending_confirmation);
        else if (payload.order_id) setPendingConf(null);
        setLiveReply('');
        setLiveTraces([]);
        setStreaming(false);
        speak(finalReply);
      },
      onError: (msg) => {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: `Oops: ${msg}`, timestamp: new Date().toISOString() },
        ]);
        setLiveReply('');
        setLiveTraces([]);
        setStreaming(false);
      },
    });
  };

  const handleAuthSuccess = async (token: string, loggedUser: User) => {
    setStoredToken(token);
    setUser(loggedUser);
    await loadWorkspace();
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setMessages([]);
    setCart(null);
    setOrders([]);
    setPendingConf(null);
  };

  const handleCartQty = async (dishId: string, qty: number) => {
    setCartError('');
    try {
      const res = await api.updateCartItem(dishId, qty);
      setCart(res.cart);
      setPendingConf(null);
    } catch (e) {
      setCartError(e instanceof Error ? e.message : 'Update failed');
    }
  };

  const handleClearCart = async () => {
    const res = await api.clearCart();
    setCart(res.cart);
    setPendingConf(null);
  };

  const handlePreviewOrder = async () => {
    setCartError('');
    try {
      const prev = await api.previewOrder();
      setPendingConf({
        confirmation_id: prev.confirmation_id,
        total: prev.total,
        high_value_required: prev.high_value_required,
        expires_at: prev.expires_at,
      });
    } catch (e) {
      setCartError(e instanceof Error ? e.message : 'Preview failed');
    }
  };

  const handlePlaceOrder = async (confirmHighValue = false) => {
    if (!pendingConf) return;
    setCartError('');
    try {
      const res = await api.placeOrder(pendingConf.confirmation_id, confirmHighValue);
      setOrders((prev) => [res.order, ...prev]);
      setPendingConf(null);
      const c = await api.getCart();
      setCart(c);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Order **${res.order.order_id}** placed from **${res.order.restaurant_name}** for **₹${res.order.total}** (ETA ~${res.order.eta_minutes} mins). Live tracking is active!`,
          timestamp: new Date().toISOString(),
          order_id: res.order.order_id,
        },
      ]);
      const p = await api.getProfile();
      setUsual(p.usual);
    } catch (e) {
      setCartError(e instanceof Error ? e.message : 'Could not place order');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const res = await api.cancelOrder(orderId);
    setOrders((prev) => prev.map((o) => (o.order_id === orderId ? res.order : o)));
  };

  const handleAdvanceOrder = async (orderId: string) => {
    const res = await api.advanceOrder(orderId);
    setOrders((prev) => prev.map((o) => (o.order_id === orderId ? res.order : o)));
  };

  const activeOrder = orders.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8f5] text-slate-500 text-sm">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 via-[#faf8f5] to-amber-50">
        <AuthModal mode="login" onAuthSuccess={handleAuthSuccess} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f5]">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-twiggy-500 to-orange-600 flex items-center justify-center text-white text-lg shadow-sm">
              🧞
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 leading-tight">
                Twiggy <span className="text-twiggy-600">Genie</span>
              </h1>
              <div className="text-[10px] font-medium text-slate-400">
                MCP · {agentProvider}
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center bg-slate-100 rounded-xl p-1 gap-1">
            {[
              { id: 'chat', label: 'Genie Chat', icon: <MessageSquare className="w-3.5 h-3.5" /> },
              { id: 'explore', label: 'Restaurants', icon: <Store className="w-3.5 h-3.5" /> },
              { id: 'orders', label: `Orders${orders.length ? ` (${orders.length})` : ''}`, icon: <Package className="w-3.5 h-3.5" /> },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id as 'chat' | 'explore' | 'orders')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  tab === item.id ? 'bg-white text-twiggy-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowGroup(true)}
              className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100 transition"
            >
              <Users className="w-3.5 h-3.5" />
              Group
            </button>
            <button
              onClick={() => setShowMcp(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
            >
              <Plug className="w-3.5 h-3.5" />
              MCP
            </button>
            <button
              onClick={() => setShowProfile(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline capitalize">{user.diet}</span>
              <span className="hidden lg:inline text-emerald-600">· {user.city}</span>
            </button>
            <button onClick={handleLogout} title="Logout" className="p-2 text-slate-400 hover:text-red-600">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5">
        {tab === 'chat' && (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Chat Column */}
            <section className="lg:col-span-8 flex flex-col h-[calc(100vh-130px)] min-h-[540px] rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              {/* Subheader */}
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Sparkles className="w-4 h-4 text-twiggy-500" />
                  <span className="font-semibold text-slate-800">{timeSlot} Genie</span>
                  <span className="hidden sm:inline text-slate-400">
                    · Guardrails active ({user.diet}{user.allergens.length ? `, no ${user.allergens.join('/')}` : ''})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSpeakReplies((s) => !s)}
                    title="Toggle speech output"
                    className={`p-1.5 rounded-lg text-xs border transition ${
                      speakReplies ? 'bg-twiggy-50 border-twiggy-200 text-twiggy-700' : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    {speakReplies ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                  {messages.length > 0 && (
                    <button
                      onClick={async () => { await api.clearChatHistory(); setMessages([]); setPendingConf(null); }}
                      className="text-[11px] font-semibold text-slate-400 hover:text-slate-700"
                    >
                      New chat
                    </button>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin">
                {messages.length === 0 && !streaming && (
                  <div className="max-w-lg mx-auto text-center py-8 space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-twiggy-500 to-orange-600 text-white flex items-center justify-center text-3xl shadow-lg">
                      🧞
                    </div>
                    <div>
                      <h2 className="text-xl font-extrabold text-slate-900">Hey {user.name}, what are you craving?</h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Try English, Hinglish, or voice ordering! Every tool call checks your diet, allergens, closed restaurants & confirmation ID in code.
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {prompts.map((p, i) => (
                        <button
                          key={i}
                          onClick={() => sendMessage(p)}
                          className="rounded-full bg-twiggy-50 border border-twiggy-200 px-3 py-1.5 text-xs font-medium text-twiggy-800 hover:bg-twiggy-100 transition"
                        >
                          {p}
                        </button>
                      ))}
                      <button
                        onClick={() => sendMessage('thoda spicy veg under 300 bhejo')}
                        className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 transition"
                      >
                        🇮🇳 “thoda spicy veg under 300”
                      </button>
                      {usual && (
                        <button
                          onClick={() => sendMessage('Order my usual')}
                          className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
                        >
                          🔁 Your usual from {usual.restaurant_name}?
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {messages.map((m, idx) => (
                  <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-slate-900 text-white rounded-br-sm'
                          : 'bg-slate-50 border border-slate-200 text-slate-700 rounded-bl-sm'
                      }`}
                    >
                      {m.role === 'user' ? m.content : formatMarkdown(m.content)}
                      {m.tool_traces && <ToolTracePanel traces={m.tool_traces} />}
                    </div>
                  </div>
                ))}

                {streaming && (
                  <div className="flex justify-start">
                    <div className="max-w-[85%] rounded-2xl px-4 py-3 text-sm bg-slate-50 border border-slate-200 text-slate-700 rounded-bl-sm">
                      {liveReply ? formatMarkdown(liveReply) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <span className="w-2 h-2 rounded-full bg-twiggy-500 animate-bounce" />
                          Genie is calling MCP tools...
                        </span>
                      )}
                      {liveTraces.length > 0 && <ToolTracePanel traces={liveTraces} />}
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input bar */}
              <form
                onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
                className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={toggleVoice}
                  title="Voice ordering (speech-to-text)"
                  className={`p-2.5 rounded-xl border transition shrink-0 ${
                    listening
                      ? 'bg-red-500 border-red-500 text-white animate-pulse'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Ask Genie... e.g. "spicy veg under ₹300 in 30 mins" or "make it two"'
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-twiggy-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={streaming || !input.trim()}
                  className="rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 text-white px-4 py-2.5 text-sm font-bold shadow-sm hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </section>

            {/* Right Sidebar: Live Cart + Active Order */}
            <aside className="lg:col-span-4 space-y-4">
              {/* Live Cart */}
              <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-twiggy-600" />
                    <h3 className="text-sm font-bold text-slate-900">Live Cart</h3>
                  </div>
                  {cart && cart.item_count > 0 && (
                    <button onClick={handleClearCart} className="text-[11px] font-semibold text-slate-400 hover:text-red-600 inline-flex items-center gap-1">
                      <Trash2 className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>

                {cartError && (
                  <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium">
                    {cartError}
                  </div>
                )}

                {!cart || cart.items.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Your cart is empty. Ask Genie to add something safe for you!
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="text-xs font-semibold text-slate-600 flex items-center justify-between">
                      <span>{cart.restaurant_name}</span>
                      {cart.eta_minutes && <span className="text-emerald-600">~{cart.eta_minutes} mins</span>}
                    </div>

                    <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto scrollbar-thin">
                      {cart.items.map((item) => (
                        <div key={item.dish_id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">{item.name}</div>
                            <div className="text-slate-400">₹{item.price} each</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50">
                              <button onClick={() => handleCartQty(item.dish_id, item.quantity - 1)} className="px-1.5 py-1 hover:text-twiggy-600">
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2 font-bold text-slate-800">{item.quantity}</span>
                              <button onClick={() => handleCartQty(item.dish_id, item.quantity + 1)} className="px-1.5 py-1 hover:text-twiggy-600">
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="w-12 text-right font-bold text-slate-900">₹{item.line_total}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                      <div className="flex justify-between"><span>Subtotal</span><span>₹{cart.subtotal}</span></div>
                      <div className="flex justify-between"><span>GST (5%)</span><span>₹{cart.tax}</span></div>
                      <div className="flex justify-between"><span>Delivery</span><span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span></div>
                      <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1">
                        <span>Total</span>
                        <span>₹{cart.total}</span>
                      </div>
                    </div>

                    {cart.exceeds_budget && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Above your default budget (₹{cart.budget})
                      </div>
                    )}

                    {pendingConf ? (
                      <div className={`rounded-xl border p-3 space-y-2 ${
                        pendingConf.high_value_required ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'
                      }`}>
                        <div className="text-[11px] font-semibold flex items-center justify-between">
                          <span className={pendingConf.high_value_required ? 'text-red-800' : 'text-emerald-800'}>
                            {pendingConf.high_value_required ? '⚠️ High-value (>₹2,000) check' : '✓ Preview ready to place'}
                          </span>
                          <code className="text-[10px] opacity-70">{pendingConf.confirmation_id}</code>
                        </div>
                        <button
                          onClick={() => handlePlaceOrder(pendingConf.high_value_required)}
                          className={`w-full rounded-xl py-2 text-xs font-bold text-white shadow transition ${
                            pendingConf.high_value_required ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                          {pendingConf.high_value_required ? `Re-confirm & Place ₹${pendingConf.total}` : `Confirm & Place ₹${pendingConf.total}`}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={handlePreviewOrder}
                        className="w-full rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 py-2.5 text-xs font-bold text-white shadow hover:opacity-95 transition"
                      >
                        Preview Order (get confirmation ID)
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Active Order Live Tracking */}
              {activeOrder && (
                <OrderTrackerCard
                  order={activeOrder}
                  compact
                  onAdvance={handleAdvanceOrder}
                  onCancel={handleCancelOrder}
                />
              )}
            </aside>
          </div>
        )}

        {tab === 'explore' && (
          <CatalogView user={user} onCartUpdate={(c) => { setCart(c); setPendingConf(null); }} />
        )}

        {tab === 'orders' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Your Orders & Live Tracking</h2>
            {orders.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-400">
                No orders yet. Ask Genie to order something tasty!
              </div>
            ) : (
              orders.map((o) => (
                <OrderTrackerCard
                  key={o.order_id}
                  order={o}
                  onAdvance={handleAdvanceOrder}
                  onCancel={handleCancelOrder}
                />
              ))
            )}
          </div>
        )}
      </main>

      {showProfile && (
        <AuthModal
          mode="profile"
          user={user}
          onProfileUpdated={(updated) => setUser(updated)}
          onClose={() => setShowProfile(false)}
        />
      )}
      {showMcp && <McpModal onClose={() => setShowMcp(false)} />}
      {showGroup && (
        <GroupOrderModal
          initialCode={groupCodeParam}
          onImported={(c) => { setCart(c); setPendingConf(null); setTab('chat'); }}
          onClose={() => setShowGroup(false)}
        />
      )}
    </div>
  );
}

export default App;
