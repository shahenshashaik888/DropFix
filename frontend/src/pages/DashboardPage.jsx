import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  IndianRupee,
  MessageSquare,
  PackageX,
  TrendingUp,
} from 'lucide-react';
import { api } from '../services/api';
import { StatCard } from '../components/StatCard';
import { formatCurrency, formatDuration, langLabel } from '../utils/format';
import { DemoRunPanel } from '../components/DemoRunPanel';

const COLORS = ['#22C55E', '#FACC15', '#38BDF8', '#F97316', '#EF4444', '#A855F7'];

const RANGE_OPTIONS = [
  { key: 'all', label: 'All Data' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'custom', label: 'Custom' },
];

export function DashboardPage() {
  const [range, setRange] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [metrics, setMetrics] = useState(null);
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    const params = { range };
    if (range === 'custom') {
      if (from) params.from = from;
      if (to) params.to = to;
    }
    setLoading(true);
    Promise.all([api.get('/dashboard/metrics', { params }), api.get('/dashboard/charts', { params })])
      .then(([mRes, cRes]) => {
        if (!active) return;
        setMetrics(mRes.data);
        setCharts(cRes.data);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [range, from, to, refreshTick]);

  const langData = (charts?.languageDistribution || []).map((d) => ({
    name: langLabel(d.language),
    value: d.value,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Operations Dashboard</h1>
          <p className="text-sm text-[#94A3B8]">
            Live NDR recovery metrics computed directly from the SQLite database (node:sqlite).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#24344F] bg-[#101A2C] p-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                onClick={() => setRange(opt.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  range === opt.key ? 'bg-[#22C55E] text-[#0B1220]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {range === 'custom' && (
            <div className="flex items-center gap-2">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input-dark py-1.5 text-xs w-auto" />
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input-dark py-1.5 text-xs w-auto" />
            </div>
          )}
        </div>
      </div>

      {/* 8 KPI Cards */}
      {loading && !metrics ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="card h-28 animate-pulse bg-[#17243A]/60" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard title="Total NDR Events" value={(metrics?.totalNdrEvents || 0).toLocaleString('en-IN')} subtitle={`${metrics?.pending || 0} pending outreach`} icon={PackageX} accent="yellow" />
          <StatCard title="Customers Contacted" value={(metrics?.customersContacted || 0).toLocaleString('en-IN')} subtitle={`${metrics?.humanTakeover || 0} in human takeover`} icon={MessageSquare} accent="blue" />
          <StatCard title="Successfully Resolved" value={(metrics?.successfullyResolved || 0).toLocaleString('en-IN')} subtitle={`${metrics?.optedOut || 0} opted out (STOP)`} icon={CheckCircle2} accent="green" />
          <StatCard title="Rescued Deliveries" value={(metrics?.rescuedDeliveries || 0).toLocaleString('en-IN')} subtitle="Re-attempted / addressed / prepaid" icon={TrendingUp} accent="green" />
          <StatCard title="RTO Confirmed" value={(metrics?.rtoConfirmed || 0).toLocaleString('en-IN')} subtitle="Refused or unrecoverable" icon={AlertTriangle} accent="red" />
          <StatCard title="Rescue Success %" value={`${metrics?.rescueSuccessPct || 0}%`} subtitle="Target: >70% re-attempt success" icon={Bot} accent="green" />
          <StatCard title="Avg Resolution Time" value={formatDuration(metrics?.avgResolutionSecs)} subtitle="Pilot target: <2 hours" icon={Clock} accent="blue" />
          <StatCard
            title="Estimated Cost Savings"
            value={formatCurrency(metrics?.estimatedCostSavingsInr)}
            subtitle={`@ ₹${metrics?.rtoCostPerShipmentInr || 175} avg RTO cost`}
            icon={IndianRupee}
            accent="green"
          />
        </div>
      )}

      <DemoRunPanel onProgress={() => setRefreshTick((t) => t + 1)} />

      {metrics?.tmsOpsNeedingAttention > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FACC15]/30 bg-[#FACC15]/10 px-4 py-3 text-sm text-[#FDE047]">
          <span>
            <strong>{metrics.tmsOpsNeedingAttention}</strong> TMS write operation(s) require reconciliation or retry.
          </span>
          <Link to="/tms" className="underline font-medium">
            Inspect TMS Ledger →
          </Link>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">NDR Events Over Time</h2>
          <p className="mb-4 text-xs text-[#94A3B8]">Daily failed first-attempt COD deliveries</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts?.ndrOverTime || []}>
                <defs>
                  <linearGradient id="ndrGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FACC15" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#FACC15" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#24344F" />
                <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} tickFormatter={(d) => d.slice(5)} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#101A2C', border: '1px solid #24344F', borderRadius: 8, color: '#F8FAFC' }} />
                <Area type="monotone" dataKey="ndr_count" name="NDR Events" stroke="#FACC15" strokeWidth={2} fill="url(#ndrGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">Rescued vs RTO Deliveries</h2>
          <p className="mb-4 text-xs text-[#94A3B8]">TMS-confirmed outcomes by resolution date (open cases are not outcomes and are excluded)</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              {(charts?.dailyRecovery || []).length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#94A3B8]">
                  No TMS-confirmed outcomes yet.
                </div>
              ) : (
              <BarChart data={charts?.dailyRecovery || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#24344F" />
                <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} tickFormatter={(d) => d.slice(5)} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#101A2C', border: '1px solid #24344F', borderRadius: 8, color: '#F8FAFC' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="rescued" name="Rescued" stackId="a" fill="#22C55E" radius={[0, 0, 0, 0]} />
                <Bar dataKey="rto" name="RTO" stackId="a" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">Failure Reasons Distribution</h2>
          <p className="mb-4 text-xs text-[#94A3B8]">Primary NDR reason codes across all shipments</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts?.failureReasons || []} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#24344F" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#94A3B8" fontSize={11} width={145} />
                <Tooltip contentStyle={{ backgroundColor: '#101A2C', border: '1px solid #24344F', borderRadius: 8, color: '#F8FAFC' }} />
                <Bar dataKey="value" name="Shipments" fill="#38BDF8" radius={[0, 6, 6, 0]}>
                  {(charts?.failureReasons || []).map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">Language Distribution & AI Resolution</h2>
          <p className="mb-4 text-xs text-[#94A3B8]">Customer chat language mix & automated success rate</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 items-center">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={langData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={78} paddingAngle={3}>
                    {langData.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: '#101A2C', border: '1px solid #24344F', borderRadius: 8, color: '#F8FAFC' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3 rounded-xl border border-[#24344F] bg-[#101A2C] p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">AI Agent Success Rate</p>
              <p className="text-3xl font-bold text-[#22C55E]">
                {charts?.aiAgentPerformance?.successRatePct ?? 0}%
              </p>
              <div className="space-y-1.5 text-xs text-[#94A3B8]">
                <div className="flex justify-between">
                  <span>Active/Total Chats</span>
                  <span className="text-[#F8FAFC] font-medium">{charts?.aiAgentPerformance?.totalConversations ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Resolved by AI</span>
                  <span className="text-[#86EFAC] font-medium">{charts?.aiAgentPerformance?.resolvedByAi ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span>Escalated to Human</span>
                  <span className="text-[#FACC15] font-medium">{charts?.aiAgentPerformance?.escalatedToHuman ?? 0}</span>
                </div>
              </div>
              <Link to="/chat" className="btn-secondary w-full py-1.5 text-xs">
                Launch WhatsApp AI Demo →
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Brand performance */}
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Top D2C Brands — NDR Volume</h2>
            <p className="text-xs text-[#94A3B8]">Shipments in the local database, by brand</p>
          </div>
          <Link to="/reports" className="text-xs text-[#86EFAC] hover:underline">View full reports →</Link>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts?.brandPerformance || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#24344F" />
              <XAxis dataKey="brand" stroke="#94A3B8" fontSize={10} interval={0} angle={-15} textAnchor="end" height={50} />
              <YAxis stroke="#94A3B8" fontSize={11} />
              <Tooltip contentStyle={{ backgroundColor: '#101A2C', border: '1px solid #24344F', borderRadius: 8, color: '#F8FAFC' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="total" name="Total NDR" fill="#38BDF8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="rescued" name="Rescued" fill="#22C55E" radius={[4, 4, 0, 0]} />
              <Bar dataKey="rto" name="RTO" fill="#EF4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
