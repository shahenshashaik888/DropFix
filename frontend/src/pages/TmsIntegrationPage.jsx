import { useEffect, useState } from 'react';
import { CheckCircle2, CloudDownload, MapPin, RefreshCw, Upload, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { formatDateTime } from '../utils/format';

export function TmsIntegrationPage() {
  const [health, setHealth] = useState(null);
  const [ops, setOps] = useState([]);
  const [imports, setImports] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [pin, setPin] = useState('560038');
  const [pinResult, setPinResult] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploading, setUploading] = useState(false);

  const loadAll = () => {
    api.get('/tms/health').then((r) => setHealth(r.data)).catch((e) => setHealth({ status: 'degraded', error: e.message }));
    api.get('/tms/operations').then((r) => setOps(r.data.data || []));
    api.get('/imports/history').then((r) => setImports(r.data.data || []));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await api.post('/tms/sync', { maxPages: 1, status: 'open' });
      setSyncResult(res.data);
      loadAll();
    } catch (err) {
      setSyncResult({ error: err.response?.data?.error?.message || 'Sync failed' });
    } finally {
      setSyncing(false);
    }
  };

  const handleCheckPin = async (e) => {
    e.preventDefault();
    const res = await api.get(`/tms/pincode/${encodeURIComponent(pin)}`);
    setPinResult(res.data);
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadResult(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.post('/imports/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setUploadResult(res.data);
      loadAll();
    } catch (err) {
      setUploadResult({ error: err.response?.data?.error?.message || 'Upload failed' });
    } finally {
      setUploading(false);
    }
  };

  const handleReconcile = async (id) => {
    await api.post(`/tms/operations/${id}/reconcile`);
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">TMS Integration & Data Import</h1>
          <p className="text-sm text-[#94A3B8]">
            Rate-limited (30 RPM), idempotent client connected to the Dellivery TMS sandbox.
          </p>
        </div>
        <button onClick={loadAll} className="btn-secondary">
          <RefreshCw className="h-4 w-4" /> Refresh Status
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* TMS Health */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Live TMS Health</h2>
            <StatusBadge status={health?.status === 'healthy' ? 'SUCCESSFUL' : health?.status === 'degraded' ? 'FAILED' : 'PENDING'} />
          </div>
          <p className="font-mono text-[11px] text-[#94A3B8] break-all">{health?.baseUrl || 'https://d2fx6o52qv8n2b.cloudfront.net'}</p>
          <div className="text-xs text-[#94A3B8] space-y-1">
            <p>Latency: <strong className="text-[#F8FAFC]">{health?.latencyMs ?? '—'} ms</strong></p>
            <p>Open NDRs in TMS: <strong className="text-[#86EFAC]">{health?.totalOpenNdrInTms ?? '—'}</strong></p>
          </div>
          <button onClick={handleSync} disabled={syncing} className="btn-primary w-full text-xs">
            <CloudDownload className="h-4 w-4" /> {syncing ? 'Syncing page 1...' : 'Sync NDR Events from TMS'}
          </button>
          {syncResult && (
            <p className={`text-[11px] ${syncResult.error ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}`}>
              {syncResult.error || `Fetched ${syncResult.fetched} • Imported ${syncResult.imported} • Dupes ${syncResult.duplicates}`}
            </p>
          )}
        </div>

        {/* Pincode Serviceability Checker */}
        <div className="card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <MapPin className="h-4 w-4 text-[#FACC15]" /> Pincode Serviceability Check
          </h2>
          <p className="text-xs text-[#94A3B8]">
            Calls live <code className="text-[#CBD5E1]">GET /v1/pincodes/:pin</code> before accepting address corrections.
          </p>
          <form onSubmit={handleCheckPin} className="flex gap-2">
            <input value={pin} onChange={(e) => setPin(e.target.value)} className="input-dark font-mono" placeholder="560038 or 999999" />
            <button type="submit" className="btn-secondary shrink-0">Verify</button>
          </form>
          {pinResult && (
            <div className={`flex items-center gap-2 rounded-lg border p-2.5 text-xs ${
              pinResult.valid && pinResult.serviceable
                ? 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#86EFAC]'
                : 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#FCA5A5]'
            }`}>
              {pinResult.valid && pinResult.serviceable ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              <span>PIN {pinResult.pincode}: valid={String(pinResult.valid)}, serviceable={String(pinResult.serviceable)}</span>
            </div>
          )}
        </div>

        {/* CSV / JSONL / ZIP Upload */}
        <div className="card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Upload className="h-4 w-4 text-[#38BDF8]" /> Import CSV / JSONL / ZIP
          </h2>
          <p className="text-xs text-[#94A3B8]">Repeatable, validated import with automatic AWB deduplication.</p>
          <label className="btn-secondary w-full cursor-pointer text-xs">
            <Upload className="h-4 w-4" /> {uploading ? 'Importing...' : 'Choose File (.csv, .jsonl, .zip)'}
            <input type="file" accept=".csv,.jsonl,.json,.zip" onChange={handleUpload} className="hidden" />
          </label>
          {uploadResult && (
            <p className={`text-[11px] ${uploadResult.error ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}`}>
              {uploadResult.error || `Total ${uploadResult.total} • Imported ${uploadResult.imported} • Dupes ${uploadResult.duplicates} • Rejected ${uploadResult.rejected}`}
            </p>
          )}
        </div>
      </div>

      {/* TMS Write Ledger */}
      <div className="card overflow-hidden">
        <div className="border-b border-[#24344F] p-4">
          <h2 className="text-sm font-semibold">Idempotent Write-Operation Ledger</h2>
          <p className="text-xs text-[#94A3B8]">Every mutation uses a deterministic Idempotency-Key and reconciles on timeout.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#24344F] bg-[#101A2C] text-[11px] uppercase text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3">AWB</th>
                <th className="px-4 py-3">Operation</th>
                <th className="px-4 py-3">Idempotency Key</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Attempts</th>
                <th className="px-4 py-3">Updated</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2E47]">
              {ops.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[#94A3B8]">No TMS write operations recorded yet.</td></tr>
              ) : (
                ops.map((op) => (
                  <tr key={op.id}>
                    <td className="px-4 py-3 font-mono text-[#86EFAC]">{op.awb}</td>
                    <td className="px-4 py-3 uppercase text-[#F8FAFC]">{op.operation_type}</td>
                    <td className="px-4 py-3 font-mono text-[10px] text-[#94A3B8]">{op.idempotency_key}</td>
                    <td className="px-4 py-3"><StatusBadge status={op.status} /></td>
                    <td className="px-4 py-3 text-[#CBD5E1]">{op.attempt_count}</td>
                    <td className="px-4 py-3 text-[#94A3B8]">{formatDateTime(op.updated_at)}</td>
                    <td className="px-4 py-3 text-right">
                      {op.status === 'RECONCILIATION_REQUIRED' && (
                        <button onClick={() => handleReconcile(op.id)} className="btn-secondary px-2.5 py-1 text-[11px]">
                          Reconcile
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Import History */}
      <div className="card p-5 space-y-3">
        <h2 className="text-sm font-semibold">Dataset Import History</h2>
        <div className="space-y-2 text-xs">
          {imports.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#24344F] bg-[#101A2C] px-4 py-2.5">
              <span className="font-medium text-[#F8FAFC]">{b.source_name}</span>
              <span className="text-[#94A3B8]">
                Total: {b.total_records} • <span className="text-[#86EFAC]">Imported: {b.imported_count}</span> • Dupes: {b.duplicate_count} • Rejected: {b.rejected_count}
              </span>
              <span className="text-[#64748B]">{formatDateTime(b.created_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
