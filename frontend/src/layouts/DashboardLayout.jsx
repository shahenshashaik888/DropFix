import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Activity,
  BarChart3,
  Building2,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareMore,
  PackageX,
  RefreshCw,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, SOCKET_URL } from '../services/api';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/ndr', label: 'NDR Shipments', icon: PackageX },
  { to: '/ops', label: 'Operations Console', icon: Activity },
  { to: '/chat', label: 'Customer Chat Demo', icon: MessageSquareMore },
  { to: '/tms', label: 'TMS Integration', icon: RefreshCw },
  { to: '/brands', label: 'Brand Config', icon: Building2 },
  { to: '/reports', label: 'Reports & Eval', icon: BarChart3 },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tmsStatus, setTmsStatus] = useState('checking');
  const [livePulse, setLivePulse] = useState(false);

  useEffect(() => {
    api
      .get('/tms/health')
      .then((res) => setTmsStatus(res.data?.status || 'healthy'))
      .catch(() => setTmsStatus('degraded'));

    const socket = io(SOCKET_URL || window.location.origin, { transports: ['websocket', 'polling'] });
    const onAny = () => {
      setLivePulse(true);
      setTimeout(() => setLivePulse(false), 1200);
    };
    socket.on('conversation:updated', onAny);
    socket.on('tms:write_confirmed', onAny);
    socket.on('conversation:takeover', onAny);
    return () => socket.disconnect();
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-[#0B1220] text-[#F8FAFC]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#1F2E47] bg-[#101A2C] transition-all duration-200 lg:static ${
          collapsed ? 'lg:w-[74px]' : 'lg:w-64'
        } ${mobileOpen ? 'w-64 translate-x-0' : 'w-64 -translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#1F2E47] px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#22C55E] text-[#0B1220] font-bold text-sm">
              DR
            </div>
            {!collapsed && (
              <div className="leading-tight truncate">
                <p className="text-sm font-semibold text-[#F8FAFC]">Dellivery</p>
                <p className="text-[11px] font-medium text-[#86EFAC]">NDR Rescue AI</p>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md border border-[#24344F] text-[#94A3B8] hover:text-[#F8FAFC]"
            title="Toggle sidebar"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-[#94A3B8]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-[#22C55E]/15 text-[#86EFAC] border border-[#22C55E]/25'
                    : 'text-[#94A3B8] hover:bg-[#17243A] hover:text-[#F8FAFC] border border-transparent'
                }`
              }
              title={collapsed ? label : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[#1F2E47] p-3 space-y-2">
          <NavLink
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                isActive ? 'bg-[#17243A] text-[#F8FAFC]' : 'text-[#94A3B8] hover:bg-[#17243A] hover:text-[#F8FAFC]'
              }`
            }
          >
            <UserCircle2 className="h-4 w-4 shrink-0" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[#F8FAFC]">{user?.name}</p>
                <p className="truncate text-[10px] text-[#94A3B8]">{user?.role?.replace('_', ' ')}</p>
              </div>
            )}
          </NavLink>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[#94A3B8] transition hover:bg-[#EF4444]/10 hover:text-[#FCA5A5]"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#1F2E47] bg-[#0B1220]/90 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="lg:hidden rounded-lg border border-[#24344F] p-2 text-[#94A3B8]">
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A3B8]">
              <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
              <span>PII Redaction Active</span>
              <span className="text-[#24344F]">•</span>
              <span className={`flex items-center gap-1.5 ${livePulse ? 'text-[#86EFAC]' : 'text-[#94A3B8]'}`}>
                <span className={`h-2 w-2 rounded-full ${livePulse ? 'bg-[#22C55E] animate-ping' : 'bg-[#22C55E]'}`} />
                Live Sync
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                tmsStatus === 'healthy'
                  ? 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#86EFAC]'
                  : tmsStatus === 'degraded'
                  ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#FCA5A5]'
                  : 'border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FDE047]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              TMS: {tmsStatus}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
