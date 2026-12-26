import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellRing, Bot, Hand, Search, Send, ShieldAlert, StickyNote, UserCheck } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { formatDateTime, formatTime, langLabel } from '../utils/format';

const FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'PENDING_RESPONSE', label: 'Pending Reply' },
  { key: 'HUMAN_TAKEOVER', label: 'Escalated / Takeover' },
  { key: 'REFUSED', label: 'RTO / Refused' },
  { key: 'RESOLVED', label: 'Resolved' },
  { key: 'OPTED_OUT', label: 'Opted Out' },
];

export function OpsConsolePage() {
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState(searchParams.get('awb') || '');
  const [list, setList] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);

  const loadList = () => {
    api.get('/conversations', { params: { filter, search } }).then((res) => {
      const data = res.data.data || [];
      setList(data);
      if (!selectedId && data[0]) setSelectedId(data[0].id);
    });
  };

  const loadDetail = (id) => {
    if (!id) return;
    api.get(`/conversations/${id}`).then((res) => setDetail(res.data));
  };

  useEffect(() => {
    loadList();
  }, [filter, search]);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId]);

  const handleTakeover = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api.post(`/conversations/${selectedId}/takeover`, { reason: 'Operator manual takeover' });
      loadDetail(selectedId);
      loadList();
    } finally {
      setBusy(false);
    }
  };

  const handleRelease = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api.post(`/conversations/${selectedId}/release`);
      loadDetail(selectedId);
      loadList();
    } finally {
      setBusy(false);
    }
  };

  const handleReminder = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await api.post('/agent/reminder', { conversationId: selectedId });
      if (res.data.escalated) alert('Max reminder limit (1) reached — escalated to human ops.');
      loadDetail(selectedId);
      loadList();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Unable to send reminder');
    } finally {
      setBusy(false);
    }
  };

  const handleSendAgentReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedId) return;
    setBusy(true);
    try {
      await api.post(`/conversations/${selectedId}/messages`, { text: replyText.trim(), sender: 'HUMAN_AGENT' });
      setReplyText('');
      loadDetail(selectedId);
      loadList();
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim() || !selectedId) return;
    await api.post(`/conversations/${selectedId}/notes`, { note: noteText.trim() });
    setNoteText('');
    loadDetail(selectedId);
  };

  const conv = detail?.conversation;
  const ship = detail?.shipment;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Operations Console</h1>
        <p className="text-sm text-[#94A3B8]">
          Monitor live AI chats, take over escalated conversations, send single reminders, and record internal notes.
        </p>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              filter === f.key
                ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#86EFAC]'
                : 'border-[#24344F] bg-[#101A2C] text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 min-h-[600px]">
        {/* Left List */}
        <div className="lg:col-span-4 card flex flex-col overflow-hidden">
          <div className="border-b border-[#24344F] p-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search AWB or brand..."
                className="input-dark pl-9 text-xs"
              />
            </div>
          </div>
          <div className="flex-1 divide-y divide-[#1F2E47] overflow-y-auto max-h-[580px]">
            {list.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#94A3B8]">
                No conversations yet. Engage a shipment from <Link to="/ndr" className="text-[#86EFAC] underline">NDR Shipments</Link> or try <Link to="/chat" className="text-[#86EFAC] underline">Customer Chat Demo</Link>.
              </div>
            ) : (
              list.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full p-3.5 text-left transition hover:bg-[#1E2F4A]/60 ${
                    selectedId === c.id ? 'bg-[#1E2F4A] border-l-2 border-[#22C55E]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#86EFAC]">{c.awb}</span>
                    <StatusBadge status={c.state} />
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#F8FAFC]">
                    {c.brand_name} • {c.customer_name_masked}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-[#94A3B8]">{c.last_message_text || 'No messages yet'}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#64748B]">
                    <span>{langLabel(c.language)} • {c.ai_controlled ? 'AI Control' : 'Human Control'}</span>
                    <span>{formatDateTime(c.updated_at)}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-8 card flex flex-col overflow-hidden">
          {!conv ? (
            <div className="flex flex-1 items-center justify-center p-10 text-sm text-[#94A3B8]">
              Select a conversation to inspect messages and take control.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#24344F] bg-[#101A2C] p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Link to={`/ndr/${encodeURIComponent(conv.awb)}`} className="font-mono text-sm font-semibold text-[#86EFAC] hover:underline">
                      {conv.awb}
                    </Link>
                    <StatusBadge status={conv.state} />
                    {!conv.ai_controlled && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F97316]/20 px-2 py-0.5 text-[10px] font-semibold text-[#FDBA74] border border-[#F97316]/40">
                        <UserCheck className="h-3 w-3" /> HUMAN IN CONTROL (AI PAUSED)
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#94A3B8]">
                    {ship?.brand_name} • {ship?.customer_name_masked} ({ship?.customer_phone_masked}) • {ship?.city} {ship?.pincode}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {conv.ai_controlled && conv.state !== 'OPTED_OUT' && (
                    <>
                      <button onClick={handleReminder} disabled={busy} className="btn-secondary px-3 py-1.5 text-xs">
                        <BellRing className="h-3.5 w-3.5" /> Reminder ({conv.reminder_count}/1)
                      </button>
                      <button onClick={handleTakeover} disabled={busy} className="btn-danger px-3 py-1.5 text-xs">
                        <Hand className="h-3.5 w-3.5" /> Human Takeover
                      </button>
                    </>
                  )}
                  {!conv.ai_controlled && (
                    <button onClick={handleRelease} disabled={busy} className="btn-primary px-3 py-1.5 text-xs">
                      <Bot className="h-3.5 w-3.5" /> Release to AI
                    </button>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[380px] bg-[#0B1220]/60">
                {(detail.messages || []).map((m) => {
                  if (m.sender === 'SYSTEM') {
                    return (
                      <div key={m.id} className="flex justify-center">
                        <span className="rounded-full border border-[#24344F] bg-[#17243A] px-3 py-1 text-[11px] text-[#94A3B8]">
                          {m.text}
                        </span>
                      </div>
                    );
                  }
                  const isCust = m.sender === 'CUSTOMER';
                  return (
                    <div key={m.id} className={`flex ${isCust ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-3.5 py-2 text-xs ${
                          isCust
                            ? 'bg-[#17243A] border border-[#24344F] text-[#F8FAFC]'
                            : m.sender === 'HUMAN_AGENT'
                            ? 'bg-[#F97316]/20 border border-[#F97316]/40 text-[#FFEDD5]'
                            : 'bg-[#22C55E]/15 border border-[#22C55E]/30 text-[#F8FAFC]'
                        }`}
                      >
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-75">
                          {m.sender_name || m.sender}
                          {m.intent ? ` • ${m.intent}` : ''}
                          {m.structured_json?.simulated && (
                            <span className="ml-1.5 rounded bg-[#A855F7]/25 px-1.5 py-0.5 text-[9px] text-[#E9D5FF]">SIMULATED</span>
                          )}
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                        <p className="mt-1 text-right text-[10px] opacity-60">{formatTime(m.created_at)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Operator reply */}
              <form onSubmit={handleSendAgentReply} className="flex items-center gap-2 border-t border-[#24344F] p-3 bg-[#101A2C]">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  disabled={busy || conv.state === 'OPTED_OUT'}
                  placeholder={conv.state === 'OPTED_OUT' ? 'Customer opted out (STOP)' : 'Send a human agent reply...'}
                  className="input-dark text-xs"
                />
                <button type="submit" disabled={busy || !replyText.trim() || conv.state === 'OPTED_OUT'} className="btn-primary px-3.5 py-2 text-xs">
                  <Send className="h-3.5 w-3.5" /> Send
                </button>
              </form>

              {/* Internal notes */}
              <div className="border-t border-[#24344F] p-3 space-y-2 bg-[#0B1220]">
                <form onSubmit={handleAddNote} className="flex items-center gap-2">
                  <StickyNote className="h-4 w-4 text-[#FACC15] shrink-0" />
                  <input
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add internal ops note (not visible to customer)..."
                    className="input-dark py-1.5 text-xs"
                  />
                  <button type="submit" className="btn-secondary px-3 py-1.5 text-xs">Save Note</button>
                </form>
                {(detail.assignments || []).filter((a) => a.internal_notes).length > 0 && (
                  <div className="space-y-1 max-h-24 overflow-y-auto pt-1">
                    {detail.assignments
                      .filter((a) => a.internal_notes)
                      .map((a) => (
                        <p key={a.id} className="text-[11px] text-[#94A3B8]">
                          <strong className="text-[#FDE047]">{a.agent_name}:</strong> {a.internal_notes}
                        </p>
                      ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {conv?.state === 'OPTED_OUT' && (
        <div className="flex items-center gap-2 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]">
          <ShieldAlert className="h-4 w-4" />
          Customer sent STOP. All automated outreach and reminders are permanently suppressed.
        </div>
      )}
    </div>
  );
}
