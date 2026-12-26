import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setMessage(res.data.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B1220] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-[#F8FAFC]">Reset Password</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">Enter your work email to receive reset instructions</p>
        </div>
        <div className="card p-6 space-y-4">
          {message ? (
            <div className="flex items-start gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 p-3 text-xs text-[#86EFAC]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">Work Email</label>
                <input type="email" required className="input-dark" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@dellivery.in" />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? 'Sending...' : 'Request Reset Link'}
              </button>
            </form>
          )}
        </div>
        <p className="text-center text-xs text-[#94A3B8]">
          <Link to="/login" className="text-[#86EFAC] hover:underline">← Back to Sign in</Link>
        </p>
      </div>
    </div>
  );
}
