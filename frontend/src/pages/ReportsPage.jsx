import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Download, IndianRupee } from 'lucide-react';
import { api } from '../services/api';
import { formatCurrency, formatDuration, langLabel } from '../utils/format';

export function ReportsPage() {
  const [summary, setSummary] = useState(null);
  const [evalReport, setEvalReport] = useState(null);

  useEffect(() => {
    api.get('/reports/summary').then((r) => setSummary(r.data));
    api.get('/reports/evaluation').then((r) => setEvalReport(r.data));
  }, []);

  const handleExportCsv = async () => {
    const res = await api.get('/reports/export', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dellivery-ndr-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports, Savings & Evaluation</h1>
          <p className="text-sm text-[#94A3B8]">
            Saved RTO Cost = Rescued Shipments × Configured Brand RTO Cost (₹150–₹200 range).
          </p>
        </div>
        <button onClick={handleExportCsv} className="btn-primary">
          <Download className="h-4 w-4" /> Export CSV Report
        </button>
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-5">
            <p className="text-xs uppercase text-[#94A3B8]">Recovery Rate</p>
            <p className="mt-2 text-2xl font-bold text-[#22C55E]">{summary.overview.recoveryRatePct}%</p>
            <p className="text-xs text-[#64748B]">{summary.overview.rescued} rescued / {summary.overview.resolvedTotal} resolved</p>
          </div>
          <div className="card p-5">
            <p className="text-xs uppercase text-[#94A3B8]">Human Intervention Rate</p>
            <p className="mt-2 text-2xl font-bold text-[#FACC15]">{summary.overview.humanInterventionRatePct}%</p>
            <p className="text-xs text-[#64748B]">{summary.overview.humanTakeover} currently escalated</p>
          </div>
          <div className="card p-5">
            <p className="text-xs uppercase text-[#94A3B8]">Avg Resolution Time</p>
            <p className="mt-2 text-2xl font-bold text-[#F8FAFC]">{formatDuration(summary.overview.avgResolutionSecs)}</p>
            <p className="text-xs text-[#64748B]">Pilot target: &lt;2 hours</p>
          </div>
          <div className="card p-5">
            <p className="flex items-center gap-1 text-xs uppercase text-[#94A3B8]"><IndianRupee className="h-3.5 w-3.5 text-[#22C55E]" /> Estimated Cost Saved</p>
            <p className="mt-2 text-2xl font-bold text-[#86EFAC]">{formatCurrency(summary.overview.estimatedCostSavedInr)}</p>
            <p className="text-xs text-[#64748B]">@ ₹{summary.overview.avgRtoCostInr}/shipment</p>
          </div>
        </div>
      )}

      {/* 300-Conversation Evaluation Harness Report */}
      {evalReport?.available && (
        <div className="card p-6 space-y-5 border-[#22C55E]/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#22C55E]/15 text-[#22C55E]">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#F8FAFC]">Original harness — 300 sample conversations (lenient)</h2>
                <p className="text-xs text-[#94A3B8]">
                  <code className="text-[#CBD5E1]">sample_conversations.jsonl</code> is the set the rules were developed against. This scorer ignores language in pass/fail,
                  checks only part of the address, and auto-passes no-reply cases. See the honest evaluation below.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/40 px-3 py-1 text-sm font-bold text-[#86EFAC]">
              <CheckCircle2 className="h-4 w-4" /> {evalReport.overall.passed}/{evalReport.overall.total} ({evalReport.overall.accuracyPct}%)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 text-xs">
            {[
              ['Intent Accuracy', evalReport.metrics.intentAccuracyPct],
              ['Outcome Accuracy', evalReport.metrics.outcomeAccuracyPct],
              ['Language Match', evalReport.metrics.languageMatchPct],
              ['Address Extraction', evalReport.metrics.addressExtractionPct],
              ['Invalid PIN Reject', evalReport.metrics.invalidPincodeRejectionPct],
              ['Slot Extraction', evalReport.metrics.slotExtractionPct],
              ['STOP Handling', evalReport.metrics.stopHandlingPct],
              ['Abuse Handling', evalReport.metrics.abuseHandlingPct],
              ['No-Promise Policy', evalReport.metrics.noPromiseHandlingPct],
              ['Off-Topic Redirect', evalReport.metrics.redirectHandlingPct],
            ].map(([label, val]) => (
              <div key={label} className="rounded-lg border border-[#24344F] bg-[#101A2C] p-3">
                <p className="text-[#94A3B8]">{label}</p>
                <p className="mt-1 text-lg font-semibold text-[#86EFAC]">{val}%</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {evalReport?.honest && <HonestEval h={evalReport.honest} />}

      {/* Breakdown tables */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="border-b border-[#24344F] p-4">
            <h2 className="text-sm font-semibold">Brand Recovery & Cost Savings</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#101A2C] text-[#94A3B8] uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Brand</th>
                  <th className="px-4 py-2.5">Total</th>
                  <th className="px-4 py-2.5">Rescued</th>
                  <th className="px-4 py-2.5">RTO</th>
                  <th className="px-4 py-2.5">RTO Cost</th>
                  <th className="px-4 py-2.5 text-right">Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2E47]">
                {(summary?.byBrand || []).map((b) => (
                  <tr key={b.brand_name}>
                    <td className="px-4 py-2.5 font-medium text-[#F8FAFC]">{b.brand_name}</td>
                    <td className="px-4 py-2.5 text-[#CBD5E1]">{b.total}</td>
                    <td className="px-4 py-2.5 text-[#86EFAC]">{b.rescued}</td>
                    <td className="px-4 py-2.5 text-[#FCA5A5]">{b.rto}</td>
                    <td className="px-4 py-2.5 text-[#94A3B8]">₹{b.rto_cost}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-[#22C55E]">{formatCurrency(b.estimated_savings_inr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card overflow-hidden">
            <div className="border-b border-[#24344F] p-4">
              <h2 className="text-sm font-semibold">Failure Reason Analysis</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#101A2C] text-[#94A3B8] uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5">Total</th>
                  <th className="px-4 py-2.5">Rescued</th>
                  <th className="px-4 py-2.5">RTO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2E47]">
                {(summary?.byReason || []).map((r) => (
                  <tr key={r.reason_code}>
                    <td className="px-4 py-2.5 text-[#F8FAFC]">{r.reason_label}</td>
                    <td className="px-4 py-2.5 text-[#CBD5E1]">{r.total}</td>
                    <td className="px-4 py-2.5 text-[#86EFAC]">{r.rescued}</td>
                    <td className="px-4 py-2.5 text-[#FCA5A5]">{r.rto}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-[#24344F] p-4">
              <h2 className="text-sm font-semibold">Language Performance</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#101A2C] text-[#94A3B8] uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Language</th>
                  <th className="px-4 py-2.5">Total</th>
                  <th className="px-4 py-2.5">Rescued</th>
                  <th className="px-4 py-2.5">RTO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2E47]">
                {(summary?.byLanguage || []).map((l) => (
                  <tr key={l.language}>
                    <td className="px-4 py-2.5 text-[#F8FAFC]">{langLabel(l.language)}</td>
                    <td className="px-4 py-2.5 text-[#CBD5E1]">{l.total}</td>
                    <td className="px-4 py-2.5 text-[#86EFAC]">{l.rescued}</td>
                    <td className="px-4 py-2.5 text-[#FCA5A5]">{l.rto}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function HonestEval({ h }) {
  const [open, setOpen] = useState(null);
  const tiles = [
    ['300 sample · lenient', `${h.sample300.lenient.passed}/${h.sample300.total}`, 'original scorer'],
    ['300 sample · strict', `${h.sample300.strict.passed}/${h.sample300.total}`, `language ${h.sample300.strict.languageAccuracyPct}%`],
    ['50 unseen · strict', `${h.unseen50.strict.passed}/${h.unseen50.total}`, `lenient ${h.unseen50.lenient.passed}/${h.unseen50.total} · never tuned on`],
    ['40 adversarial', `${h.adversarial40.passed}/${h.adversarial40.total}`, 'safety + correctness'],
  ];
  const lists = {
    sample: h.sample300.failures.map((f) => [f.id, `${f.action} · ${f.language}`, f.turn, f.why]),
    unseen: h.unseen50.failures.map((f) => [f.id, `${f.action} · ${f.language}`, f.turn, f.why]),
    adversarial: h.adversarial40.failures.map((f) => [f.id, f.category, f.turn, f.why]),
  };
  return (
    <div className="card p-6 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-[#F8FAFC]">Honest evaluation</h2>
        <p className="text-xs text-[#94A3B8]">
          Agent mode: {h.aiMode}. Strict scoring requires correct language and exact address fields, uses {h.strictPincodeCheck} for pincodes, and runs no-reply
          cases through the real reminder → escalation path. The unseen and adversarial sets were written and frozen (SHA-256 recorded) before the first run.
          Generated {new Date(h.generatedAt).toLocaleString()}.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 text-xs">
        {tiles.map(([label, val, sub]) => (
          <div key={label} className="rounded-lg border border-[#24344F] bg-[#101A2C] p-3">
            <p className="text-[#94A3B8]">{label}</p>
            <p className="mt-1 text-lg font-semibold text-[#F8FAFC]">{val}</p>
            <p className="text-[11px] text-[#94A3B8]">{sub}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-[#94A3B8]">
        Overfitting audit: {h.overfitAudit.rulePhrasesAppearingVerbatimInSamples} multi-word phrases in the rule regexes appear verbatim in the sample set, and{' '}
        {h.overfitAudit.sampleTurnsContainingSuchAPhrase} of {h.overfitAudit.distinctSampleTurns} distinct sample customer turns contain one. e.g. “{h.overfitAudit.examples.slice(0, 6).join('”, “')}”.
      </p>
      <div className="flex flex-wrap gap-2 text-xs">
        {[['sample', 'Sample-set strict failures'], ['unseen', 'Unseen-set failures'], ['adversarial', 'Adversarial failures']].map(([k, label]) => (
          <button key={k} onClick={() => setOpen(open === k ? null : k)} className="btn-secondary py-1 text-xs">
            {label} ({lists[k].length})
          </button>
        ))}
      </div>
      {open && (
        <div className="overflow-x-auto rounded-lg border border-[#24344F]">
          <table className="w-full text-left text-[11px]">
            <tbody className="divide-y divide-[#1F2E47]">
              {lists[open].map(([id, kind, turn, why]) => (
                <tr key={id} className="align-top">
                  <td className="p-2 font-mono text-[#94A3B8]">{id}</td>
                  <td className="p-2 text-[#CBD5E1]">{kind}</td>
                  <td className="p-2 text-[#F8FAFC] max-w-md">{turn}</td>
                  <td className="p-2 text-[#FCA5A5] max-w-md">{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
