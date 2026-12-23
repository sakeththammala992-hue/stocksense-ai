import React, { useEffect, useState } from 'react';
import { Calculator, RefreshCw, ShoppingCart, ChevronDown, ChevronUp, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, canEditInventory } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { StatCard } from '../components/StatCard';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';

export function ReplenishmentPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = canEditInventory(user?.role);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [onlyNeedsReorder, setOnlyNeedsReorder] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .get('/replenishment/recommendations')
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const recalculateAll = async () => {
    setRecalculating(true);
    try {
      const res = await api.post('/replenishment/recalculate');
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRecalculating(false);
    }
  };

  const generatePo = async (rec) => {
    try {
      const res = await api.post('/replenishment/generate-po', {
        productId: rec.productId,
        quantity: rec.recommendedOrderQty,
        notes: `Auto-generated from ROP (${rec.reorderPoint.value}) & EOQ (${rec.eoq.value}) engine. Shelf-life capped: ${rec.shelfLifeCapApplied ? 'Yes' : 'No'}.`,
      });
      toast.success(`Purchase Order ${res.purchaseOrder.poNumber} created for ${rec.recommendedOrderQty} ${rec.unit}.`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <LoadingState label="Computing ROP, Safety Stock, and EOQ recommendations..." />;
  if (!data) return null;

  const list = onlyNeedsReorder ? data.recommendations.filter((r) => r.needsReorder) : data.recommendations;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Reorder Required" value={data.summary.reorderRequiredCount} subtitle={`of ${data.summary.totalAnalyzed} active SKUs`} icon={AlertTriangle} tone="amber" />
        <StatCard title="Critical Priority" value={data.summary.criticalCount} subtitle="At or below Safety Stock" icon={AlertTriangle} tone="red" />
        <StatCard title="Est. Replenishment Spend" value={formatCurrency(data.summary.totalEstimatedSpend)} subtitle={`${data.summary.totalRecommendedUnits} total recommended units`} icon={ShoppingCart} tone="navy" />
        <StatCard title="Shelf-Life Guard Active" value={data.summary.shelfLifeCappedCount} subtitle="Orders capped to avoid waste" icon={Calculator} tone="emerald" />
      </div>

      {/* Formula Key Card */}
      <div className="card p-4 bg-navy-50/70 border-navy-200 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 text-xs text-navy-950">
          <p className="font-bold flex items-center gap-1.5">
            <Calculator className="h-4 w-4 text-navy-700" /> Transparent Mathematical Engine (click any row to inspect full formula inputs & derivation)
          </p>
          <p className="font-mono text-[11px] text-navy-800">
            SS = Z × √(LT·σ_d² + d̄²·σ_LT²) &nbsp;|&nbsp; ROP = (d̄ × LT) + SS &nbsp;|&nbsp; EOQ = √(2·D·S / H) &nbsp;|&nbsp; Effective Pos = Usable − ExpiringRisk + Open POs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
            <input type="checkbox" checked={onlyNeedsReorder} onChange={(e) => setOnlyNeedsReorder(e.target.checked)} />
            Reorder Only
          </label>
          {canEdit && (
            <button className="btn-primary py-2 text-xs" onClick={recalculateAll} disabled={recalculating}>
              <RefreshCw className={`h-3.5 w-3.5 ${recalculating ? 'animate-spin' : ''}`} /> Recalculate All
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {list.map((rec) => {
          const isOpen = expandedId === rec.productId;
          return (
            <div key={rec.productId} className="card overflow-hidden">
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-slate-900">{rec.name}</h4>
                    <Badge tone={rec.urgency === 'critical' ? 'red' : rec.urgency === 'high' ? 'orange' : rec.urgency === 'medium' ? 'amber' : 'emerald'}>
                      {rec.urgency.toUpperCase()}
                    </Badge>
                    {rec.shelfLifeCapApplied && <Badge tone="purple">Shelf-Life Capped</Badge>}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    {rec.sku} · Supplier: {rec.supplier?.name || 'Unassigned'} · Cover: {rec.daysOfCover >= 999 ? '∞' : `${rec.daysOfCover}d`}
                  </p>
                </div>

                <div className="grid grid-cols-4 gap-4 text-center text-xs min-w-[280px]">
                  <div>
                    <p className="text-slate-400 font-semibold uppercase text-[10px]">Effective Pos</p>
                    <p className="font-bold text-slate-900 text-sm">{rec.inventoryPosition}</p>
                    {rec.incomingPoQty > 0 && <p className="text-[10px] text-emerald-700">+{rec.incomingPoQty} PO</p>}
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold uppercase text-[10px]">Safety Stock</p>
                    <p className="font-bold text-slate-900 text-sm">{rec.safetyStock.value}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold uppercase text-[10px]">ROP</p>
                    <p className="font-bold text-navy-900 text-sm">{rec.reorderPoint.value}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 font-semibold uppercase text-[10px]">EOQ</p>
                    <p className="font-bold text-navy-900 text-sm">{rec.eoq.value}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {rec.needsReorder ? (
                    canEdit ? (
                      <button onClick={() => generatePo(rec)} className="btn-primary py-2 text-xs">
                        <ShoppingCart className="h-3.5 w-3.5" /> Order {rec.recommendedOrderQty} ({formatCurrency(rec.estimatedOrderCost)})
                      </button>
                    ) : (
                      <Badge tone="amber">Order {rec.recommendedOrderQty} {rec.unit}</Badge>
                    )
                  ) : (
                    <Badge tone="emerald"><CheckCircle2 className="h-3.5 w-3.5" /> Healthy</Badge>
                  )}
                  <button
                    onClick={() => setExpandedId(isOpen ? null : rec.productId)}
                    className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
                    title="Inspect Formulas"
                  >
                    {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-slate-100 bg-slate-50/70 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="rounded-xl bg-white border border-slate-200 p-3.5">
                    <p className="font-bold text-navy-900">1. Safety Stock = {rec.safetyStock.value} {rec.unit}</p>
                    <p className="font-mono text-[10px] text-slate-500 mt-1">{rec.safetyStock.formula}</p>
                    <div className="mt-2 space-y-0.5 text-slate-600">
                      <p>Z-Score: <b>{rec.safetyStock.inputs.serviceLevelZ}</b> · Lead Time: <b>{rec.safetyStock.inputs.leadTimeDays}d</b></p>
                      <p>σ_d: <b>{rec.safetyStock.inputs.demandStdDev}</b> · σ_LT: <b>{rec.safetyStock.inputs.leadTimeStdDev}</b></p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-3.5">
                    <p className="font-bold text-navy-900">2. Reorder Point = {rec.reorderPoint.value} {rec.unit}</p>
                    <p className="font-mono text-[10px] text-slate-500 mt-1">{rec.reorderPoint.formula}</p>
                    <div className="mt-2 space-y-0.5 text-slate-600">
                      <p>Lead-Time Demand: <b>{rec.reorderPoint.leadTimeDemand}</b> ({rec.reorderPoint.inputs.avgDailyDemand}/d × {rec.reorderPoint.inputs.leadTimeDays}d)</p>
                      <p>Expiring Risk Deduction: <b>−{rec.unitsAtRiskExpiring}</b></p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white border border-slate-200 p-3.5">
                    <p className="font-bold text-navy-900">3. EOQ = {rec.eoq.value} {rec.unit}</p>
                    <p className="font-mono text-[10px] text-slate-500 mt-1">{rec.eoq.formula}</p>
                    <div className="mt-2 space-y-0.5 text-slate-600">
                      <p>Annual Demand (D): <b>{rec.eoq.inputs.annualDemand}</b> · S: <b>${rec.eoq.inputs.orderingCost}</b> · H: <b>${rec.eoq.inputs.holdingCostPerUnit}/yr</b></p>
                      <p>Orders/yr: <b>{rec.eoq.ordersPerYear}</b> · Est. Annual Cost: <b>{formatCurrency(rec.eoq.totalAnnualRelevantCost)}</b></p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
