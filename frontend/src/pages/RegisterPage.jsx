import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(name, email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B1220] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#22C55E] text-[#0B1220] font-bold text-lg">
            DR
          </div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">Create Account</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">Join the Dellivery NDR Rescue Operations Desk</p>
        </div>
        <div className="card p-6 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">Full Name</label>
              <input className="input-dark" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Nair" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">Work Email</label>
              <input type="email" className="input-dark" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="priya@dellivery.in" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">Password</label>
              <input type="password" className="input-dark" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 6 characters" />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
              {loading ? 'Creating account...' : 'Create Support Agent Account'}
            </button>
          </form>
        </div>
        <p className="text-center text-xs text-[#94A3B8]">
          Already have an account? <Link to="/login" className="text-[#86EFAC] hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
