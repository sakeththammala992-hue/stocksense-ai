import React from 'react';

export function Badge({ children, tone = 'slate', className = '' }) {
  const styles = {
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    navy: 'bg-navy-50 text-navy-900 border-navy-200',
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    orange: 'bg-orange-50 text-orange-800 border-orange-200',
    red: 'bg-red-50 text-red-800 border-red-200',
    sky: 'bg-sky-50 text-sky-800 border-sky-200',
    purple: 'bg-purple-50 text-purple-800 border-purple-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        styles[tone] || styles.slate
      } ${className}`}
    >
      {children}
    </span>
  );
}
