import { useState } from 'react';
import { CheckCircle2, Shield, UserCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [saved, setSaved] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    const res = await api.put('/auth/profile', { name });
    setUser(res.data.user);
    localStorage.setItem('dlv_user', JSON.stringify(res.data.user));
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Profile & Access</h1>
        <p className="text-sm text-[#94A3B8]">Manage your operator profile and review assigned RBAC permissions.</p>
      </div>
      <div className="card p-6 space-y-5">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#22C55E]/15 text-[#22C55E]">
            <UserCircle2 className="h-8 w-8" />
          </div>
          <div>
            <p className="font-semibold text-[#F8FAFC]">{user?.name}</p>
            <p className="text-sm text-[#94A3B8]">{user?.email}</p>
            <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#22C55E]/30 bg-[#22C55E]/10 px-2.5 py-0.5 text-[11px] text-[#86EFAC]">
              <Shield className="h-3 w-3" /> {user?.role}
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4 border-t border-[#24344F] pt-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">Display Name</label>
            <input className="input-dark" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn-primary">Save Changes</button>
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs text-[#86EFAC]">
                <CheckCircle2 className="h-4 w-4" /> Saved
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
