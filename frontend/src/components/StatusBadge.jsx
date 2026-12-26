const STATUS_STYLES = {
  RESCHEDULED: 'bg-[#22C55E]/15 text-[#86EFAC] border-[#22C55E]/30',
  RESOLVED: 'bg-[#22C55E]/15 text-[#86EFAC] border-[#22C55E]/30',
  SUCCESSFUL: 'bg-[#22C55E]/15 text-[#86EFAC] border-[#22C55E]/30',
  COMPLETED: 'bg-[#22C55E]/15 text-[#86EFAC] border-[#22C55E]/30',
  PENDING: 'bg-[#FACC15]/15 text-[#FDE047] border-[#FACC15]/30',
  CONTACTED: 'bg-[#38BDF8]/15 text-[#7DD3FC] border-[#38BDF8]/30',
  ACTIVE: 'bg-[#38BDF8]/15 text-[#7DD3FC] border-[#38BDF8]/30',
  AWAITING_CUSTOMER: 'bg-[#FACC15]/15 text-[#FDE047] border-[#FACC15]/30',
  AWAITING_CONFIRMATION: 'bg-[#FACC15]/15 text-[#FDE047] border-[#FACC15]/30',
  PROCESSING: 'bg-[#38BDF8]/15 text-[#7DD3FC] border-[#38BDF8]/30',
  RECONCILIATION_REQUIRED: 'bg-[#FACC15]/20 text-[#FDE047] border-[#FACC15]/40',
  HUMAN_TAKEOVER: 'bg-[#F97316]/15 text-[#FDBA74] border-[#F97316]/30',
  PAUSED_HUMAN: 'bg-[#F97316]/15 text-[#FDBA74] border-[#F97316]/30',
  ESCALATED: 'bg-[#F97316]/15 text-[#FDBA74] border-[#F97316]/30',
  RTO_CONFIRMED: 'bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/30',
  FAILED: 'bg-[#EF4444]/15 text-[#FCA5A5] border-[#EF4444]/30',
  OPTED_OUT: 'bg-[#94A3B8]/15 text-[#CBD5E1] border-[#94A3B8]/30',
  IDLE: 'bg-[#94A3B8]/10 text-[#94A3B8] border-[#94A3B8]/20',
};

export function StatusBadge({ status }) {
  const key = String(status || 'IDLE').toUpperCase();
  const cls = STATUS_STYLES[key] || STATUS_STYLES.IDLE;
  const label = key.replace(/_/g, ' ');
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-85" />
      {label}
    </span>
  );
}
