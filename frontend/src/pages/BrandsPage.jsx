import { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Edit3, Plus, X } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const ALL_ACTIONS = ['reattempt', 'address_update', 'landmark_update', 'prepaid', 'rto', 'opt_out', 'human_takeover'];
const ALL_LANGS = ['en', 'hi', 'hinglish', 'ta'];

export function BrandsPage() {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPS_MANAGER';
  const [brands, setBrands] = useState([]);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = () => {
    api.get('/brands').then((res) => setBrands(res.data.data || []));
  };

  useEffect(() => {
    load();
  }, []);

  const openEdit = (b) => {
    setEditing({
      id: b.id,
      name: b.name,
      communication_tone: b.config.communication_tone,
      rto_cost_per_shipment: b.config.rto_cost_per_shipment,
      max_reminders: b.config.max_reminders,
      escalation_threshold_mins: b.config.escalation_threshold_mins,
      allowed_recovery_actions: [...b.config.allowed_recovery_actions],
      supported_languages: [...b.config.supported_languages],
      auto_start_ai: b.config.auto_start_ai,
    });
  };

  const toggleItem = (field, item) => {
    setEditing((prev) => {
      const has = prev[field].includes(item);
      return {
        ...prev,
        [field]: has ? prev[field].filter((x) => x !== item) : [...prev[field], item],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: editing.name,
        config: {
          communication_tone: editing.communication_tone,
          rto_cost_per_shipment: Number(editing.rto_cost_per_shipment),
          max_reminders: Number(editing.max_reminders),
          escalation_threshold_mins: Number(editing.escalation_threshold_mins),
          allowed_recovery_actions: editing.allowed_recovery_actions,
          supported_languages: editing.supported_languages,
          auto_start_ai: editing.auto_start_ai,
        },
      };
      if (editing.id) {
        await api.put(`/brands/${editing.id}`, payload);
      } else {
        await api.post('/brands', payload);
      }
      setEditing(null);
      load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Brand Configuration</h1>
          <p className="text-sm text-[#94A3B8]">
            Per-brand AI tone, allowed recovery actions, supported languages, reminder caps, and RTO cost settings.
          </p>
        </div>
        {canEdit && (
          <button
            onClick={() =>
              setEditing({
                id: null,
                name: '',
                communication_tone: 'polite_concise',
                rto_cost_per_shipment: 175,
                max_reminders: 1,
                escalation_threshold_mins: 120,
                allowed_recovery_actions: ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'],
                supported_languages: ['en', 'hi', 'hinglish', 'ta'],
                auto_start_ai: true,
              })
            }
            className="btn-primary"
          >
            <Plus className="h-4 w-4" /> Add Brand
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {brands.map((b) => (
          <div key={b.id} className="card p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#22C55E]/15 text-[#22C55E]">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-[#F8FAFC]">{b.name}</h3>
                  <p className="text-xs text-[#94A3B8]">{b.shipment_count} NDR shipments • {b.rescued_count} rescued</p>
                </div>
              </div>
              {canEdit && (
                <button onClick={() => openEdit(b)} className="rounded-lg border border-[#24344F] p-1.5 text-[#94A3B8] hover:text-[#F8FAFC]">
                  <Edit3 className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[#101A2C] p-2.5 border border-[#24344F]">
                <p className="text-[#64748B]">Tone</p>
                <p className="font-medium text-[#F8FAFC]">{b.config.communication_tone.replace(/_/g, ' ')}</p>
              </div>
              <div className="rounded-lg bg-[#101A2C] p-2.5 border border-[#24344F]">
                <p className="text-[#64748B]">RTO Cost</p>
                <p className="font-medium text-[#86EFAC]">₹{b.config.rto_cost_per_shipment}</p>
              </div>
              <div className="rounded-lg bg-[#101A2C] p-2.5 border border-[#24344F]">
                <p className="text-[#64748B]">Max Reminders</p>
                <p className="font-medium text-[#F8FAFC]">{b.config.max_reminders}</p>
              </div>
              <div className="rounded-lg bg-[#101A2C] p-2.5 border border-[#24344F]">
                <p className="text-[#64748B]">Auto-Start AI</p>
                <p className="font-medium text-[#F8FAFC]">{b.config.auto_start_ai ? 'Enabled' : 'Manual'}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {b.config.supported_languages.map((l) => (
                <span key={l} className="rounded-full bg-[#38BDF8]/10 px-2 py-0.5 text-[10px] font-medium uppercase text-[#7DD3FC] border border-[#38BDF8]/25">
                  {l}
                </span>
              ))}
              {b.config.allowed_recovery_actions.slice(0, 4).map((a) => (
                <span key={a} className="rounded-full bg-[#22C55E]/10 px-2 py-0.5 text-[10px] font-medium text-[#86EFAC] border border-[#22C55E]/25">
                  {a.replace(/_/g, ' ')}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleSave} className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">{editing.id ? `Configure ${editing.name}` : 'Add Brand'}</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#94A3B8]">Brand Name</label>
              <input className="input-dark" required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Communication Tone</label>
                <select className="input-dark" value={editing.communication_tone} onChange={(e) => setEditing({ ...editing, communication_tone: e.target.value })}>
                  <option value="polite_concise">Polite & Concise</option>
                  <option value="friendly_casual">Friendly & Casual</option>
                  <option value="warm_reassuring">Warm & Reassuring</option>
                  <option value="professional_concise">Professional</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">RTO Cost (₹150–₹200+)</label>
                <input type="number" min={50} max={1000} className="input-dark" value={editing.rto_cost_per_shipment} onChange={(e) => setEditing({ ...editing, rto_cost_per_shipment: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Max Reminders (policy cap 1)</label>
                <input type="number" min={0} max={2} className="input-dark" value={editing.max_reminders} onChange={(e) => setEditing({ ...editing, max_reminders: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#94A3B8]">Escalation Threshold (mins)</label>
                <input type="number" min={15} max={1440} className="input-dark" value={editing.escalation_threshold_mins} onChange={(e) => setEditing({ ...editing, escalation_threshold_mins: e.target.value })} />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#94A3B8]">Supported Languages</label>
              <div className="flex flex-wrap gap-2">
                {ALL_LANGS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => toggleItem('supported_languages', l)}
                    className={`rounded-md border px-3 py-1 text-xs uppercase ${
                      editing.supported_languages.includes(l) ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#86EFAC]' : 'border-[#24344F] text-[#94A3B8]'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#94A3B8]">Allowed Recovery Actions</label>
              <div className="flex flex-wrap gap-2">
                {ALL_ACTIONS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleItem('allowed_recovery_actions', a)}
                    className={`rounded-md border px-2.5 py-1 text-xs ${
                      editing.allowed_recovery_actions.includes(a) ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#86EFAC]' : 'border-[#24344F] text-[#94A3B8]'
                    }`}
                  >
                    {a.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary">
                <CheckCircle2 className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
