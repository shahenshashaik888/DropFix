import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bot, CheckCheck, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { formatCurrency, formatTime } from '../utils/format';

const QUICK_TESTS = [
  { label: 'EN Reschedule', lang: 'en', text: 'I was travelling. Deliver tomorrow in the evening please' },
  { label: 'Hinglish Slot', lang: 'hinglish', text: 'Main ghar pe nahi tha, parso subah theek hai' },
  { label: 'Hindi Slot', lang: 'hi', text: 'माफ़ कीजिए, फ़ोन बंद था। कल शाम को भेज दीजिए।' },
  { label: 'Tamil Slot', lang: 'ta', text: 'ஆம் வேண்டும். நாளை காலை வாருங்கள்.' },
  { label: 'Wrong Address', lang: 'en', text: 'Address is wrong. Flat 302, Shanti Apartments, near SBI ATM, pincode 560038' },
  { label: 'Invalid PIN', lang: 'hinglish', text: 'Address galat hai. B-17 Green Park, SBI ATM ke paas, pincode 11001' },
  { label: 'Prepaid / UPI', lang: 'en', text: 'I did not have cash. Can I pay online instead?' },
  { label: 'Discount Ask', lang: 'hinglish', text: 'Discount do toh le lunga' },
  { label: 'STOP Opt-out', lang: 'en', text: 'STOP' },
];

export function CustomerChatPage() {
  const [shipments, setShipments] = useState([]);
  const [selectedAwb, setSelectedAwb] = useState('');
  const [language, setLanguage] = useState('en');
  const [conversation, setConversation] = useState(null);
  const [activeShipment, setActiveShipment] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [aiMode, setAiMode] = useState('');
  const [lastStructured, setLastStructured] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    api.get('/public/chat/demo-shipments').then((res) => {
      const list = res.data.shipments || [];
      setShipments(list);
      setAiMode(res.data.aiMode || 'deterministic_dev');
      if (list[0]) setSelectedAwb(list[0].awb);
    });
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typing]);

  const startDemo = async (awbOverride = null, langOverride = null) => {
    const awb = awbOverride || selectedAwb;
    const lang = langOverride || language;
    if (!awb) return;
    setTyping(true);
    setLastStructured(null);
    try {
      const res = await api.post('/public/chat/start', { awb, language: lang });
      setConversation(res.data.conversation);
      setActiveShipment(res.data.shipment);
      setMessages(res.data.messages || []);
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Unable to start conversation');
    } finally {
      setTyping(false);
    }
  };

  const sendMessage = async (textOverride = null) => {
    const text = (textOverride ?? input).trim();
    if (!text || !conversation || typing) return;
    setInput('');
    const tempId = `tmp_${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, sender: 'CUSTOMER', text, created_at: new Date().toISOString() }]);
    setTyping(true);
    try {
      const res = await api.post(`/public/chat/${conversation.id}/messages`, { text });
      setConversation(res.data.conversation);
      setLastStructured(res.data.structured || null);
      const agentMsgs = res.data.agentMessages || [];
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.data.customerMessage,
        ...agentMsgs,
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { id: `err_${Date.now()}`, sender: 'SYSTEM', text: err.response?.data?.error?.message || 'Failed to send message', created_at: new Date().toISOString() },
      ]);
    } finally {
      setTyping(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1220] text-[#F8FAFC] p-4 lg:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/dashboard" className="btn-secondary px-3 py-1.5 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" /> Dashboard
            </Link>
            <div>
              <h1 className="text-lg font-semibold">Dellivery WhatsApp AI Recovery Chat</h1>
              <p className="text-xs text-[#94A3B8]">
                Connected to live backend AI orchestrator & TMS sandbox ({aiMode || 'loading'})
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22C55E]/30 bg-[#22C55E]/10 px-3 py-1 text-xs text-[#86EFAC]">
            <ShieldCheck className="h-3.5 w-3.5" /> Real Backend • PII Masked
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Demo setup & quick multilingual prompts */}
          <div className="lg:col-span-4 space-y-4">
            <div className="card p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">1. Select Real Pilot Shipment</h2>
              <select
                className="input-dark text-xs"
                value={selectedAwb}
                onChange={(e) => setSelectedAwb(e.target.value)}
              >
                {shipments.map((s) => (
                  <option key={s.awb} value={s.awb}>
                    {s.awb} • {s.brand_name} ({s.reason_label})
                  </option>
                ))}
              </select>

              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Opening Language</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { code: 'en', label: 'EN' },
                    { code: 'hinglish', label: 'Hinglish' },
                    { code: 'hi', label: 'हिन्दी' },
                    { code: 'ta', label: 'தமிழ்' },
                  ].map((l) => (
                    <button
                      key={l.code}
                      onClick={() => setLanguage(l.code)}
                      className={`rounded-md border px-2 py-1.5 text-xs font-medium transition ${
                        language === l.code
                          ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#86EFAC]'
                          : 'border-[#24344F] bg-[#101A2C] text-[#94A3B8]'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <button onClick={() => startDemo()} disabled={typing || !selectedAwb} className="btn-primary w-full">
                <Sparkles className="h-4 w-4" /> Start New Chat Session
              </button>
            </div>

            {conversation && (
              <div className="card p-4 space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">Quick Test Replies</h2>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TESTS.map((qt) => (
                    <button
                      key={qt.label}
                      onClick={() => sendMessage(qt.text)}
                      disabled={typing}
                      className="rounded-md border border-[#24344F] bg-[#101A2C] px-2.5 py-1 text-[11px] text-[#CBD5E1] transition hover:border-[#22C55E]/40 hover:text-[#86EFAC]"
                    >
                      {qt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {lastStructured && (
              <div className="card p-4 space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#86EFAC]">Structured AI Output</h2>
                <pre className="max-h-56 overflow-auto rounded-lg bg-[#0B1220] p-3 text-[11px] text-[#CBD5E1] border border-[#24344F]">
                  {JSON.stringify(lastStructured, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Right: WhatsApp-style Phone Chat Window */}
          <div className="lg:col-span-8">
            <div className="flex h-[680px] flex-col overflow-hidden rounded-2xl border border-[#24344F] bg-[#0B141A] shadow-2xl">
              {/* WhatsApp Header */}
              <div className="flex items-center justify-between border-b border-[#202C33] bg-[#101A2C] px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#22C55E] text-[#0B1220]">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#F8FAFC]">Dellivery Assistant</p>
                    <p className="text-[11px] text-[#86EFAC]">
                      {activeShipment
                        ? `${activeShipment.brand_name} • ${activeShipment.awb} • ${activeShipment.payment_mode} ${formatCurrency(activeShipment.cod_amount)}`
                        : 'Official Delivery Recovery Channel'}
                    </p>
                  </div>
                </div>
                {conversation && <StatusBadge status={conversation.state} />}
              </div>

              {/* Messages */}
              <div
                className="flex-1 overflow-y-auto p-4 space-y-3"
                style={{
                  backgroundImage: 'radial-gradient(rgba(34,197,94,0.04) 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              >
                {!conversation ? (
                  <div className="flex h-full flex-col items-center justify-center text-center text-sm text-[#94A3B8] space-y-3">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#17243A] text-[#22C55E]">
                      <Bot className="h-7 w-7" />
                    </div>
                    <p>Select a real pilot shipment on the left and click <strong className="text-[#F8FAFC]">Start New Chat Session</strong>.</p>
                    <p className="text-xs max-w-sm">
                      Test English, Hindi, Hinglish, or Tamil. The AI validates pincodes against the live TMS and executes idempotent write-backs only after you confirm.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    if (m.sender === 'SYSTEM') {
                      return (
                        <div key={m.id} className="flex justify-center">
                          <span className="rounded-full bg-[#17243A] px-3 py-1 text-[11px] text-[#94A3B8] border border-[#24344F]">
                            {m.text}
                          </span>
                        </div>
                      );
                    }
                    const isCustomer = m.sender === 'CUSTOMER';
                    return (
                      <div key={m.id} className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow ${
                            isCustomer
                              ? 'rounded-tr-sm bg-[#005C4B] text-[#E9EDEF]'
                              : 'rounded-tl-sm bg-[#17243A] text-[#F8FAFC] border border-[#24344F]'
                          }`}
                        >
                          <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                          <div className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${isCustomer ? 'text-[#86EFAC]/80' : 'text-[#94A3B8]'}`}>
                            <span>{formatTime(m.created_at)}</span>
                            {isCustomer && <CheckCheck className="h-3 w-3" />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {typing && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-[#24344F] bg-[#17243A] px-4 py-3">
                      <span className="h-2 w-2 rounded-full bg-[#86EFAC] animate-bounce" />
                      <span className="h-2 w-2 rounded-full bg-[#86EFAC] animate-bounce [animation-delay:150ms]" />
                      <span className="h-2 w-2 rounded-full bg-[#86EFAC] animate-bounce [animation-delay:300ms]" />
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Input bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex items-center gap-2 border-t border-[#202C33] bg-[#101A2C] p-3"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={!conversation || conversation.state === 'OPTED_OUT' || typing}
                  placeholder={
                    !conversation
                      ? 'Start a chat session first...'
                      : conversation.state === 'OPTED_OUT'
                      ? 'Customer opted out (STOP) — automated chat closed'
                      : 'Type a customer message in English, Hindi, Hinglish, or Tamil...'
                  }
                  className="input-dark rounded-full py-2.5 px-4"
                />
                <button
                  type="submit"
                  disabled={!conversation || !input.trim() || typing || conversation.state === 'OPTED_OUT'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#22C55E] text-[#0B1220] transition hover:bg-[#16A34A] disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
