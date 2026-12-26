import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  MessageSquareMore,
  Package,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { formatCurrency, formatDateTime, langLabel } from '../utils/format';

export function ShipmentDetailPage() {
  const { awb } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .get(`/shipments/${encodeURIComponent(awb)}`)
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [awb]);

  const handleEngage = async () => {
    setActionBusy(true);
    try {
      await api.post('/conversations', { awb });
      navigate(`/ops?awb=${encodeURIComponent(awb)}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleReconcile = async (opId) => {
    setActionBusy(true);
    try {
      await api.post(`/tms/operations/${opId}/reconcile`);
      load();
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return <div className="card p-10 text-center text-sm text-[#94A3B8]">Loading shipment {awb}...</div>;
  }
  if (!data?.shipment) {
    return <div className="card p-10 text-center text-sm text-[#FCA5A5]">Shipment not found.</div>;
  }

  const { shipment: s, ndrEvents, timeline, tmsOperations, outcomes } = data;

  const iconForStatus = (st) => {
    if (st === 'success') return <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />;
    if (st === 'danger') return <AlertTriangle className="h-4 w-4 text-[#EF4444]" />;
    if (st === 'warning' || st === 'pending') return <Clock className="h-4 w-4 text-[#FACC15]" />;
    return <Info className="h-4 w-4 text-[#38BDF8]" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link to="/ndr" className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to NDR Shipments
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold text-[#F8FAFC]">{s.awb}</h1>
            <StatusBadge status={s.ndr_status} />
            <StatusBadge status={s.ai_agent_status} />
          </div>
          <p className="text-sm text-[#94A3B8]">
            {s.brand_name} • Order {s.order_id} • {s.payment_mode} ({formatCurrency(s.cod_amount)})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={load} className="btn-secondary">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          {!s.opted_out && (
            <button onClick={handleEngage} disabled={actionBusy} className="btn-primary">
              <MessageSquareMore className="h-4 w-4" /> Open AI Recovery Chat
            </button>
          )}
        </div>
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card p-5 space-y-2 text-sm">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            <Package className="h-4 w-4 text-[#22C55E]" /> Customer & Order
          </p>
          <p className="text-[#F8FAFC] font-medium">{s.customer_name_masked}</p>
          <p className="font-mono text-xs text-[#94A3B8]">{s.customer_phone_masked} (masked)</p>
          <p className="text-xs text-[#94A3B8]">Preferred Lang: <span className="text-[#F8FAFC]">{langLabel(s.language)}</span></p>
          <p className="text-xs text-[#94A3B8]">TMS Status: <span className="font-mono text-[#86EFAC]">{s.tms_status}</span></p>
          {s.next_attempt_date && (
            <p className="text-xs text-[#86EFAC]">Next Attempt: {s.next_attempt_date} ({s.next_attempt_slot})</p>
          )}
        </div>

        <div className="card p-5 space-y-2 text-sm">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            <MapPin className="h-4 w-4 text-[#FACC15]" /> Delivery Address
          </p>
          <p className="text-[#F8FAFC]">{s.address_line1}</p>
          {s.landmark && <p className="text-xs text-[#94A3B8]">Landmark: {s.landmark}</p>}
          <p className="text-xs text-[#94A3B8]">{s.city} — <span className="font-mono text-[#F8FAFC]">{s.pincode}</span></p>
        </div>

        <div className="card p-5 space-y-2 text-sm">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            <Bot className="h-4 w-4 text-[#38BDF8]" /> Latest NDR Attempt
          </p>
          {ndrEvents[0] ? (
            <>
              <p className="text-[#F8FAFC] font-medium">{ndrEvents[0].reason_label}</p>
              <p className="text-xs text-[#94A3B8]">{ndrEvents[0].courier_remark || ndrEvents[0].reason_code}</p>
              <p className="text-xs text-[#94A3B8]">Attempt #{ndrEvents[0].attempt_no} • {formatDateTime(ndrEvents[0].attempted_at)}</p>
            </>
          ) : (
            <p className="text-xs text-[#94A3B8]">No NDR event details.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Chronological Shipment Timeline */}
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold">Shipment Timeline</h2>
          <div className="space-y-4">
            {timeline.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">No timeline events yet.</p>
            ) : (
              timeline.map((ev) => (
                <div key={ev.id} className="flex gap-3">
                  <div className="mt-0.5 flex flex-col items-center">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#24344F] bg-[#101A2C]">
                      {iconForStatus(ev.status)}
                    </div>
                    <div className="w-px flex-1 bg-[#24344F]" />
                  </div>
                  <div className="pb-4 min-w-0">
                    <p className="text-sm font-medium text-[#F8FAFC]">{ev.title}</p>
                    {ev.description && <p className="text-xs text-[#94A3B8] mt-0.5">{ev.description}</p>}
                    <p className="text-[11px] text-[#64748B] mt-1">
                      {formatDateTime(ev.occurred_at)} • actor: {ev.actor}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* TMS Write Operations Ledger & Recovery Outcomes */}
        <div className="space-y-6">
          <div className="card p-5">
            <h2 className="mb-4 text-sm font-semibold">TMS Write-Back Ledger (Idempotent)</h2>
            {tmsOperations.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">No TMS write-back operations initiated yet for this shipment.</p>
            ) : (
              <div className="space-y-3">
                {tmsOperations.map((op) => (
                  <div key={op.id} className="rounded-lg border border-[#24344F] bg-[#101A2C] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold uppercase text-[#F8FAFC]">{op.operation_type}</span>
                      <StatusBadge status={op.status} />
                    </div>
                    <p className="font-mono text-[10px] text-[#64748B] break-all">Key: {op.idempotency_key}</p>
                    <p className="text-[#94A3B8]">Attempts: {op.attempt_count} • Endpoint: <code className="text-[#CBD5E1]">{op.endpoint}</code></p>
                    {op.last_error && <p className="text-[#FCA5A5]">Error: {op.last_error}</p>}
                    {op.status === 'RECONCILIATION_REQUIRED' && (
                      <button onClick={() => handleReconcile(op.id)} disabled={actionBusy} className="btn-secondary mt-2 py-1 text-[11px]">
                        Reconcile with TMS
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold">Recovery Outcomes</h2>
            {outcomes.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">No confirmed outcome yet.</p>
            ) : (
              <div className="space-y-2">
                {outcomes.map((o) => (
                  <div key={o.id} className="rounded-lg border border-[#24344F] bg-[#101A2C] p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#86EFAC]">{o.outcome_type}</span>
                      <span className={o.confirmed_by_tms ? 'text-[#22C55E]' : 'text-[#FACC15]'}>
                        {o.confirmed_by_tms ? 'TMS Confirmed' : 'Unconfirmed'}
                      </span>
                    </div>
                    <p className="text-[#94A3B8]">Language: {langLabel(o.language)} • {formatDateTime(o.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
