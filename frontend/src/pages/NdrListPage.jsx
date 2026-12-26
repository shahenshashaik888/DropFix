import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ExternalLink, MessageSquarePlus, Search } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { formatDateTime, langLabel } from '../utils/format';

const STATUS_TABS = [
  { key: 'ALL', label: 'All NDR' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'CONTACTED', label: 'Contacted' },
  { key: 'RESOLVED', label: 'Resolved' },
  { key: 'RESCHEDULED', label: 'Rescheduled' },
  { key: 'RTO_CONFIRMED', label: 'RTO Confirmed' },
  { key: 'HUMAN_TAKEOVER', label: 'Human Takeover' },
];

const REASONS = [
  { key: 'ALL', label: 'All Reasons' },
  { key: 'CUSTOMER_NOT_REACHABLE', label: 'Customer Unreachable' },
  { key: 'ADDRESS_ISSUE', label: 'Wrong Address' },
  { key: 'FUTURE_DELIVERY_REQUESTED', label: 'Customer Not Available' },
  { key: 'CUSTOMER_REFUSED', label: 'Customer Refused' },
  { key: 'COD_NOT_READY', label: 'COD Not Ready' },
];

export function NdrListPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [status, setStatus] = useState('ALL');
  const [reason, setReason] = useState('ALL');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [startingAwb, setStartingAwb] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setLoading(true);
    api
      .get('/shipments', { params: { status, reason, search: debouncedSearch, page, limit: 15 } })
      .then((res) => {
        setRows(res.data.data || []);
        setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
      })
      .finally(() => setLoading(false));
  }, [status, reason, debouncedSearch, page]);

  const handleStartChat = async (e, awb) => {
    e.stopPropagation();
    setStartingAwb(awb);
    try {
      await api.post('/conversations', { awb });
      navigate(`/ops?awb=${encodeURIComponent(awb)}`);
    } catch (err) {
      alert(err.response?.data?.error?.message || 'Could not start AI conversation');
    } finally {
      setStartingAwb(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">NDR Shipments</h1>
          <p className="text-sm text-[#94A3B8]">
            {pagination.total.toLocaleString('en-IN')} failed deliveries loaded from database (PII masked).
          </p>
        </div>
      </div>

      {/* Status filter tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setStatus(t.key);
              setPage(1);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              status === t.key
                ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#86EFAC]'
                : 'border-[#24344F] bg-[#101A2C] text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Search + Reason filter */}
      <div className="card p-4 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by AWB, Order ID, Brand, Pincode, or Customer..."
            className="input-dark pl-9"
          />
        </div>
        <select
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setPage(1);
          }}
          className="input-dark md:w-56"
        >
          {REASONS.map((r) => (
            <option key={r.key} value={r.key}>{r.label}</option>
          ))}
        </select>
      </div>

      {/* Data Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#24344F] bg-[#101A2C] text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3">AWB Number</th>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Brand</th>
                <th className="px-4 py-3">Failure Reason</th>
                <th className="px-4 py-3">Pincode</th>
                <th className="px-4 py-3">Lang</th>
                <th className="px-4 py-3">NDR Status</th>
                <th className="px-4 py-3">AI Status</th>
                <th className="px-4 py-3">Last Contacted</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2E47]">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={12} className="px-4 py-3">
                      <div className="h-5 animate-pulse rounded bg-[#1E2F4A]" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-[#94A3B8]">
                    No NDR shipments match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.awb}
                    onClick={() => navigate(`/ndr/${encodeURIComponent(row.awb)}`)}
                    className="cursor-pointer transition hover:bg-[#1E2F4A]/60"
                  >
                    <td className="px-4 py-3 font-mono font-medium text-[#86EFAC] whitespace-nowrap">{row.awb}</td>
                    <td className="px-4 py-3 text-[#CBD5E1] whitespace-nowrap">{row.order_id}</td>
                    <td className="px-4 py-3 text-[#F8FAFC] whitespace-nowrap">{row.customer_name_masked}</td>
                    <td className="px-4 py-3 font-mono text-[#94A3B8] whitespace-nowrap">{row.customer_phone_masked}</td>
                    <td className="px-4 py-3 text-[#F8FAFC] whitespace-nowrap">{row.brand_name}</td>
                    <td className="px-4 py-3 text-[#CBD5E1] whitespace-nowrap">{row.reason_label || row.reason_code}</td>
                    <td className="px-4 py-3 font-mono text-[#94A3B8]">{row.pincode}</td>
                    <td className="px-4 py-3 text-[#94A3B8]">{langLabel(row.language)}</td>
                    <td className="px-4 py-3"><StatusBadge status={row.ndr_status} /></td>
                    <td className="px-4 py-3"><StatusBadge status={row.ai_agent_status} /></td>
                    <td className="px-4 py-3 text-[#94A3B8] whitespace-nowrap">{formatDateTime(row.last_contacted_at)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!row.opted_out && (
                          <button
                            onClick={(e) => handleStartChat(e, row.awb)}
                            disabled={startingAwb === row.awb}
                            className="inline-flex items-center gap-1 rounded-md border border-[#22C55E]/30 bg-[#22C55E]/10 px-2 py-1 text-[11px] font-medium text-[#86EFAC] hover:bg-[#22C55E]/20"
                            title="Activate AI chat"
                          >
                            <MessageSquarePlus className="h-3 w-3" />
                            {startingAwb === row.awb ? '...' : 'Engage'}
                          </button>
                        )}
                        <ExternalLink className="h-3.5 w-3.5 text-[#64748B]" />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-[#24344F] bg-[#101A2C] px-4 py-3 text-xs text-[#94A3B8]">
          <span>
            Page <strong className="text-[#F8FAFC]">{pagination.page}</strong> of <strong className="text-[#F8FAFC]">{pagination.totalPages}</strong> ({pagination.total.toLocaleString('en-IN')} records)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
