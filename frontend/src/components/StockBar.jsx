import React from 'react';

export function StockBar({ usable, reorderPoint, maxRef }) {
  const u = Math.max(0, Number(usable) || 0);
  const rop = Math.max(1, Number(reorderPoint) || 10);
  const cap = Math.max(rop * 2.2, u, Number(maxRef) || 0, 10);
  const pct = Math.min(100, Math.round((u / cap) * 100));
  const ropPct = Math.min(98, Math.round((rop / cap) * 100));

  const barColor =
    u <= 0 ? 'bg-red-600' : u <= rop * 0.6 ? 'bg-red-500' : u <= rop ? 'bg-amber-500' : 'bg-emerald-500';

  return (
    <div className="w-full min-w-[110px]">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="font-semibold text-slate-800">{u}</span>
        <span className="text-slate-400">ROP {rop}</span>
      </div>
      <div className="relative h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${pct}%` }} />
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-navy-900/70"
          style={{ left: `${ropPct}%` }}
          title={`Reorder Point: ${rop}`}
        />
      </div>
    </div>
  );
}
