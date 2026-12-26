import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FlaskConical, Play } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatTime } from '../utils/format';

const STATUS_STYLE = {
  PASS: 'bg-[#22C55E]/15 text-[#86EFAC] border-[#22C55E]/30',
  FAIL: 'bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/30',
  ERROR: 'bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/30',
  RUNNING: 'bg-[#38BDF8]/15 text-[#7DD3FC] border-[#38BDF8]/30',
  QUEUED: 'bg-[#17243A] text-[#94A3B8] border-[#24344F]',
};

/**
 * "Run demo": 10 fresh sandbox NDRs through the real agent and the real TMS client.
 * Everything shown here is read back from the database; customer replies are simulated and labelled.
 */
export function DemoRunPanel({ onProgress }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);
  const [showLedger, setShowLedger] = useState(false);
  const timer = useRef(null);
  const canRun = ['ADMIN', 'OPS_MANAGER'].includes(user?.role);

  const load = () =>
    api.get('/demo/runs/latest').then((r) => {
      setData(r.data);
      return r.data;
    });

  const poll = () => {
    clearTimeout(timer.current);
    load().then((d) => {
      onProgress?.();
      if (d?.run?.active || d?.run?.status === 'RUNNING') timer.current = setTimeout(poll, 2000);
    });
  };

  useEffect(() => {
    load().then((d) => d?.run?.active && poll());
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      await api.post('/demo/run');
      poll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not start demo');
    } finally {
      setStarting(false);
    }
  };

  const run = data?.run;
  const cases = data?.cases || [];
  const running = run?.active || run?.status === 'RUNNING';
  const passed = cases.filter((c) => c.status === 'PASS').length;

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
            <FlaskConical className="h-4 w-4 text-[#A855F7]" /> Run demo — 10 sandbox cases
          </h2>
          <p className="mt-1 max-w-3xl text-xs text-[#94A3B8]">
            Creates 10 fresh NDRs in the TMS sandbox and runs each through the real agent and the real TMS write client:
            reschedule, address change, prepaid, refusal, STOP, abuse, unclear reply and human takeover. Customer replies are{' '}
            <span className="text-[#E9D5FF]">simulated</span> and labelled as such; every result below is read back from the database and TMS ledger.
            The 2,000 backlog cases are not touched.
          </p>
        </div>
        {canRun && (
          <button onClick={start} disabled={starting || running} className="btn-primary text-xs disabled:opacity-50">
            <Play className="h-3.5 w-3.5" /> {running ? `Running… ${run.completed_cases}/${run.total_cases}` : 'Run demo'}
          </button>
        )}
      </div>
      {error && <p className="mt-3 text-xs text-[#FCA5A5]">{error}</p>}

      {run && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-[#94A3B8]">
            Last run {formatTime(run.started_at)} by {run.started_by || 'system'} — <span className="text-[#F8FAFC]">{run.status}</span>
            {!running && ` · ${passed}/${cases.length} cases matched expectations`}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#94A3B8]">
                <tr>
                  <th className="py-1.5 pr-3">#</th>
                  <th className="py-1.5 pr-3">Case</th>
                  <th className="py-1.5 pr-3">AWB (TMS sandbox)</th>
                  <th className="py-1.5 pr-3">Shipment status</th>
                  <th className="py-1.5 pr-3">TMS ledger</th>
                  <th className="py-1.5 pr-3">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#24344F]">
                {cases.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td className="py-1.5 pr-3 text-[#94A3B8]">{c.seq}</td>
                    <td className="py-1.5 pr-3 text-[#F8FAFC]">{c.label}</td>
                    <td className="py-1.5 pr-3 font-mono">
                      {c.awb ? (
                        <span className="flex gap-2">
                          <Link className="text-[#86EFAC] hover:underline" to={`/ndr/${c.awb}`}>{c.awb}</Link>
                          <Link className="text-[#7DD3FC] hover:underline" to={`/ops?awb=${c.awb}`}>chat</Link>
                        </span>
                      ) : '—'}
                    </td>
                    <td className="py-1.5 pr-3">{c.observed?.ndr_status || '—'}</td>
                    <td className="py-1.5 pr-3 font-mono text-[11px]">{c.observed ? c.observed.ledger.join(', ') || 'no writes' : '—'}</td>
                    <td className="py-1.5 pr-3">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[c.status] || STATUS_STYLE.QUEUED}`}>{c.status}</span>
                      {c.error && <p className="mt-1 max-w-xs text-[11px] text-[#FCA5A5]">{c.error}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button onClick={() => setShowLedger((v) => !v)} className="text-xs text-[#86EFAC] hover:underline">
            {showLedger ? 'Hide' : 'Show'} TMS write ledger rows for this run ({data.ledger.length})
          </button>
          {showLedger && (
            <div className="overflow-x-auto rounded-lg border border-[#24344F]">
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="bg-[#101A2C] text-[#94A3B8]">
                  <tr>
                    <th className="p-2">AWB</th>
                    <th className="p-2">Operation</th>
                    <th className="p-2">Payload</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">HTTP</th>
                    <th className="p-2">Attempts</th>
                    <th className="p-2">Idempotency-Key</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#24344F]">
                  {data.ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="p-2">{l.awb}</td>
                      <td className="p-2">{l.operation_type}</td>
                      <td className="p-2 max-w-xs break-all">{JSON.stringify(l.request_payload)}</td>
                      <td className="p-2">{l.status}</td>
                      <td className="p-2">{l.last_http_status ?? '—'}</td>
                      <td className="p-2">{l.attempt_count}</td>
                      <td className="p-2">{l.idempotency_key}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
