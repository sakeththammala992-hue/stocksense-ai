import React, { useEffect, useState } from 'react';
import { ShieldAlert, Ban, Tag, Play, CheckCircle2, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatDate, canEditInventory, canRecordMovement } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { StatCard } from '../components/StatCard';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';

export function ExpiryControlPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = canEditInventory(user?.role);
  const canIssue = canRecordMovement(user?.role);

  const [data, setData] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');

  const [fefoProductId, setFefoProductId] = useState('');
  const [fefoQty, setFefoQty] = useState(40);
  const [fefoPlan, setFefoPlan] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const [expRes, prodRes] = await Promise.all([
        api.get('/expiry/overview'),
        api.get('/products'),
      ]);
      setData(expRes);
      setProducts(prodRes.products);
      if (!fefoProductId && prodRes.products.length > 0) setFefoProductId(prodRes.products[0]._id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const simulateFefo = async () => {
    if (!fefoProductId) return;
    try {
      const res = await api.post('/expiry/fefo/simulate', { productId: fefoProductId, quantity: Number(fefoQty) });
      setFefoPlan(res);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const executeFefo = async () => {
    if (!fefoProductId) return;
    try {
      const res = await api.post('/expiry/fefo/issue', {
        productId: fefoProductId,
        quantity: Number(fefoQty),
        type: 'sale',
        notes: 'Dispatched via FEFO Control Console',
      });
      toast.success(`Issued ${res.plan.allocatedTotal} units of ${res.product} in FEFO order.`);
      setFefoPlan(null);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const applyDiscount = async (batchId, discountPct) => {
    try {
      await api.post(`/expiry/apply-discount/${batchId}`, { discountPct });
      toast.success(`Applied ${discountPct}% clearance discount.`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const writeOffBatch = async (batchId, batchNumber) => {
    if (!window.confirm(`Write off expired/at-risk batch ${batchNumber}? Stock will be set to 0.`)) return;
    try {
      await api.post(`/batches/${batchId}/writeoff`, { reason: 'Expired batch quarantined & written off' });
      toast.success(`Batch ${batchNumber} written off.`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <LoadingState label="Analyzing batch shelf life and FEFO queue..." />;
  if (!data) return null;

  const { summary, buckets, allBatches } = data;
  const rows =
    tab === 'expired'
      ? buckets.expired
      : tab === 'within7'
      ? buckets.within7
      : tab === 'within15'
      ? buckets.within15
      : tab === 'within30'
      ? buckets.within30
      : allBatches;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard title="Expired (Blocked)" value={summary.expiredCount} subtitle={`${summary.expiredUnits} units locked`} icon={Ban} tone="red" />
        <StatCard title="Expiring ≤ 7d" value={summary.within7Count} subtitle={`${summary.within7Units} units critical`} icon={ShieldAlert} tone="orange" />
        <StatCard title="Expiring 8–15d" value={summary.within15Count} subtitle={`${summary.within15Units} units warning`} icon={Tag} tone="amber" />
        <StatCard title="Expiring 16–30d" value={summary.within30Count} subtitle={`${summary.within30Units} units watch`} icon={Tag} tone="sky" />
        <StatCard title="Value at Risk" value={formatCurrency(summary.totalValueAtRisk)} subtitle={`${summary.totalUnitsAtRisk} at-risk units`} icon={ShieldAlert} tone="navy" />
      </div>

      {/* Interactive FEFO Simulator & Dispatcher */}
      <div className="card p-5 border-navy-200 bg-gradient-to-br from-white to-navy-50/40">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h3 className="text-base font-bold text-navy-950">FEFO (First Expiry, First Out) Allocation Simulator & Issue</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Select a product and quantity to preview exact batch draw order. Expired batches are strictly excluded and blocked.
            </p>
          </div>
          <Badge tone="navy">Strict Expiry Safety Lock ON</Badge>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[240px]">
            <label className="label">Product</label>
            <select className="input py-2" value={fefoProductId} onChange={(e) => { setFefoProductId(e.target.value); setFefoPlan(null); }}>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} ({p.usableStock} usable{p.expiredStock > 0 ? `, ${p.expiredStock} expired blocked` : ''})
                </option>
              ))}
            </select>
          </div>
          <div className="w-32">
            <label className="label">Issue Qty</label>
            <input type="number" min="1" className="input py-2" value={fefoQty} onChange={(e) => setFefoQty(e.target.value)} />
          </div>
          <button className="btn-secondary py-2" onClick={simulateFefo}>
            <Play className="h-4 w-4" /> Simulate FEFO
          </button>
          {canIssue && (
            <button className="btn-primary py-2" onClick={executeFefo}>
              <CheckCircle2 className="h-4 w-4" /> Execute Issue
            </button>
          )}
        </div>

        {fefoPlan && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900">
                Allocation Plan for {fefoPlan.product.name}: {fefoPlan.plan.allocatedTotal} / {fefoPlan.plan.requestedQty} {fefoPlan.product.unit}
              </p>
              <Badge tone={fefoPlan.plan.canFulfill ? 'emerald' : 'red'}>
                {fefoPlan.plan.canFulfill ? 'Fulfillable' : `Shortfall: ${fefoPlan.plan.shortfallQty}`}
              </Badge>
            </div>

            {fefoPlan.plan.blockedExpiredBatches.length > 0 && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800 font-medium">
                Blocked expired batch(es):{' '}
                {fefoPlan.plan.blockedExpiredBatches.map((b) => `${b.batchNumber} (${b.quantity} units, ${b.daysToExpiry}d)`).join(', ')}
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {fefoPlan.plan.allocations.map((a, idx) => (
                <div key={a.batchId} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
                  <div className="flex items-center justify-between font-bold text-emerald-900">
                    <span>#{idx + 1} · {a.batchNumber}</span>
                    <span>Take {a.allocatedQty}</span>
                  </div>
                  <p className="text-emerald-700 mt-1">
                    Expires in {a.daysToExpiry}d ({formatDate(a.expiryDate)}) · Remaining: {a.remainingAfter}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: `All Batches (${allBatches.length})` },
          { id: 'expired', label: `Expired (${summary.expiredCount})` },
          { id: 'within7', label: `≤ 7 Days (${summary.within7Count})` },
          { id: 'within15', label: `8–15 Days (${summary.within15Count})` },
          { id: 'within30', label: `16–30 Days (${summary.within30Count})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition border ${
              tab === t.id
                ? 'bg-navy-900 text-white border-navy-900 shadow-sm'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Batch Risk Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4">Product & Batch</th>
                <th className="py-3 px-3">Expiry / Days Left</th>
                <th className="py-3 px-3">Qty / At Risk</th>
                <th className="py-3 px-3">Risk Score</th>
                <th className="py-3 px-3">Recommended Action</th>
                <th className="py-3 px-4 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((b) => (
                <tr key={b.batchId} className={b.daysToExpiry <= 0 ? 'bg-red-50/40' : 'hover:bg-slate-50/70'}>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{b.productName}</p>
                    <p className="text-xs font-mono text-slate-500">{b.batchNumber} · {b.warehouseLocation}</p>
                  </td>
                  <td className="py-3 px-3">
                    <Badge tone={b.daysToExpiry <= 0 ? 'red' : b.daysToExpiry <= 7 ? 'orange' : b.daysToExpiry <= 15 ? 'amber' : b.daysToExpiry <= 30 ? 'sky' : 'emerald'}>
                      {b.daysToExpiry <= 0 ? `Expired ${Math.abs(b.daysToExpiry)}d ago` : `${b.daysToExpiry}d left`}
                    </Badge>
                    <p className="text-[11px] text-slate-500 mt-0.5">{formatDate(b.expiryDate)}</p>
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-slate-900">{b.quantity} {b.unit}</p>
                    <p className={`text-xs font-semibold ${b.unitsAtRisk > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {b.unitsAtRisk > 0 ? `${b.unitsAtRisk} at risk (${formatCurrency(b.valueAtRisk)})` : 'Expected full sell-through'}
                    </p>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            b.riskScore >= 75 ? 'bg-red-600' : b.riskScore >= 45 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${b.riskScore}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-800">{b.riskScore}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 max-w-xs">
                    <p className="text-xs text-slate-700 font-medium">{b.recommendedAction}</p>
                    {b.appliedDiscountPct > 0 && (
                      <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
                        Active Discount: {b.appliedDiscountPct}% off
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {b.daysToExpiry <= 0 ? (
                      canIssue && (
                        <button onClick={() => writeOffBatch(b.batchId, b.batchNumber)} className="btn-danger py-1.5 px-3 text-xs">
                          <Trash2 className="h-3.5 w-3.5" /> Write Off
                        </button>
                      )
                    ) : b.recommendedDiscountPct > 0 && canEdit ? (
                      <button
                        onClick={() => applyDiscount(b.batchId, b.recommendedDiscountPct)}
                        className="btn-secondary py-1.5 px-3 text-xs border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
                      >
                        <Tag className="h-3.5 w-3.5" /> Apply {b.recommendedDiscountPct}% Off
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">FEFO Active</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
