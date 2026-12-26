import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Lock, Mail, MessageSquareMore, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Sign-in failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (demoEmail, demoPass) => {
    setEmail(demoEmail);
    setPassword(demoPass);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B1220] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#22C55E] text-[#0B1220] font-bold text-lg shadow-lg shadow-[#22C55E]/20">
            DR
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Dellivery NDR Rescue</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">AI-Powered Failed Delivery Recovery Platform</p>
        </div>

        <div className="card p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">Work Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="input-dark pl-9"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-[#94A3B8]">Password</label>
                <Link to="/forgot-password" className="text-xs text-[#86EFAC] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-dark pl-9"
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
              {loading ? 'Signing in...' : 'Sign in to Operations Console'}
            </button>
          </form>

          {import.meta.env.DEV && (
          <div className="border-t border-[#24344F] pt-4 space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" /> Development Demo Accounts
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => quickFill('admin@dellivery.in', 'Admin@123')} className="btn-secondary px-2 py-1.5 text-[11px]">
                Admin
              </button>
              <button type="button" onClick={() => quickFill('ops@dellivery.in', 'Ops@123')} className="btn-secondary px-2 py-1.5 text-[11px]">
                Ops Mgr
              </button>
              <button type="button" onClick={() => quickFill('agent@dellivery.in', 'Agent@123')} className="btn-secondary px-2 py-1.5 text-[11px]">
                Agent
              </button>
            </div>
            <p className="text-[11px] text-[#64748B]">
              Demo: <code className="text-[#94A3B8]">admin@dellivery.in</code> / <code className="text-[#94A3B8]">Admin@123</code>
            </p>
          </div>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-[#94A3B8]">
          <Link to="/register" className="hover:text-[#F8FAFC]">
            Create account →
          </Link>
          <Link to="/chat" className="inline-flex items-center gap-1.5 text-[#86EFAC] hover:underline">
            <MessageSquareMore className="h-3.5 w-3.5" /> Open Customer Chat Demo
          </Link>
        </div>
      </div>
    </div>
  );
}
