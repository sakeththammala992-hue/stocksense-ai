import React, { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, FileBarChart2 } from 'lucide-react';
import { api } from '../lib/api';
import { exportReportPdf } from '../lib/pdfExport';
import { LoadingState } from '../components/LoadingState';
import { useToast } from '../components/ToastProvider';

const REPORT_TYPES = [
  { id: 'inventory', label: 'Inventory Valuation', desc: 'Cost value, retail value & margin by SKU' },
  { id: 'expiry', label: 'Expiry & Batch Risk', desc: 'All batches with remaining shelf life & value' },
  { id: 'low-stock', label: 'Low-Stock & Reorder', desc: 'SKUs below ROP with EOQ & estimated cost' },
  { id: 'suppliers', label: 'Supplier Performance', desc: 'Lead times, on-time rates & spend history' },
];

export function ReportsPage() {
  const [type, setType] = useState('inventory');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  useEffect(() => {
    setLoading(true);
    api
      .get(`/reports/${type}`)
      .then(setReport)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [type]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            onClick={() => setType(rt.id)}
            className={`card p-4 text-left transition border ${
              type === rt.id
                ? 'bg-navy-900 text-white border-navy-900 shadow-elevated'
                : 'bg-white text-slate-900 border-slate-200 hover:border-navy-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <FileBarChart2 className={`h-4 w-4 ${type === rt.id ? 'text-sky-300' : 'text-navy-700'}`} />
              <p className="font-bold text-sm">{rt.label}</p>
            </div>
            <p className={`text-xs mt-1 ${type === rt.id ? 'text-slate-300' : 'text-slate-500'}`}>{rt.desc}</p>
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Generating report..." />
      ) : report ? (
        <div className="card overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{report.title}</h3>
              <div className="flex flex-wrap gap-4 mt-1.5 text-xs text-slate-600">
                {Object.entries(report.summary || {}).map(([k, v]) => (
                  <span key={k}>
                    {k.replace(/([A-Z])/g, ' $1').trim()}: <b className="text-navy-900">{v}</b>
                  </span>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="btn-secondary py-2 text-xs"
                onClick={() =>
                  api
                    .downloadCsv(`/reports/${type}?format=csv`, `stocksense-${type}-report.csv`)
                    .catch((e) => toast.error(e.message))
                }
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export CSV
              </button>
              <button className="btn-primary py-2 text-xs" onClick={() => exportReportPdf(report)}>
                <FileDown className="h-4 w-4" /> Export PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  {report.columns.map((c) => (
                    <th key={c.key} className="py-3 px-4 whitespace-nowrap">{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {report.columns.map((c) => (
                      <td key={c.key} className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {row[c.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
