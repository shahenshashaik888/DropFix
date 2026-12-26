export function StatCard({ title, value, subtitle, icon: Icon, accent = 'green', trend = null }) {
  const accentMap = {
    green: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/25',
    yellow: 'bg-[#FACC15]/15 text-[#FACC15] border-[#FACC15]/25',
    red: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/25',
    blue: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/25',
  };
  return (
    <div className="card p-5 transition duration-200 hover:border-[#334A6F]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">{title}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#F8FAFC]">{value}</p>
        </div>
        {Icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${accentMap[accent] || accentMap.green}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
      {(subtitle || trend) && (
        <div className="mt-3 flex items-center justify-between text-xs text-[#94A3B8]">
          <span>{subtitle}</span>
          {trend && <span className="font-medium text-[#86EFAC]">{trend}</span>}
        </div>
      )}
    </div>
  );
}
