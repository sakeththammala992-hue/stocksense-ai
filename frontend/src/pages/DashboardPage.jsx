import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  DollarSign,
  AlertTriangle,
  ClockAlert,
  TrendingUp,
  Bell,
  ArrowRight,
  Cpu,
  Database,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../lib/api';
import { formatCurrency, formatNumber } from '../lib/format';
import { StatCard } from '../components/StatCard';
import { Badge } from '../components/Badge';
import { StockBar } from '../components/StockBar';
import { LoadingState } from '../components/LoadingState';
import { useToast } from '../components/ToastProvider';

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const load = () => {
    setLoading(true);
    api
      .get('/dashboard')
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingState label="Loading dashboard analytics..." />;
  if (!data) return null;

  const { kpis, systemStatus, movementTrend, categoryValuation, expiryBreakdown, lowStockProducts, recentAlerts } = data;

  return (
    <div className="space-y-6">
      {/* Data Mode & Engine Status Banner */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-navy-900 to-navy-800 text-white border-navy-800">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
            <Database className="h-3.5 w-3.5 text-sky-300" />
            {systemStatus.dbMode === 'mongo' ? 'MongoDB Connected' : 'Local Persisted Store (Mongo-ready)'}
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
            <Cpu className="h-3.5 w-3.5 text-emerald-300" />
            AI Engine: {systemStatus.aiServiceLabel}
          </div>
          <div className="flex items-center gap-2 rounded-full bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-xs font-semibold text-amber-200">
            {systemStatus.dataMode === 'sample'
              ? `Sample Demo Data (${systemStatus.sampleProducts} SKUs)`
              : systemStatus.dataMode === 'mixed'
              ? `Mixed: ${systemStatus.liveProducts} Live · ${systemStatus.sampleProducts} Sample`
              : systemStatus.dataMode === 'live'
              ? `Live Business Data (${systemStatus.liveProducts} SKUs)`
              : 'No Products Yet'}
          </div>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3.5 py-1.5 text-xs font-semibold transition"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Products"
          value={formatNumber(kpis.totalProducts)}
          subtitle={`${formatNumber(kpis.totalAvailableUnits)} usable units in stock`}
          icon={Package}
          tone="navy"
          trend={`${kpis.totalSuppliers} active suppliers`}
        />
        <StatCard
          title="Inventory Value (Cost)"
          value={formatCurrency(kpis.totalInventoryValue)}
          subtitle={`Retail value: ${formatCurrency(kpis.totalRetailValue)}`}
          icon={DollarSign}
          tone="emerald"
          trend={`${kpis.openPurchaseOrders} open POs (${formatCurrency(kpis.openPoValue)})`}
        />
        <StatCard
          title="Low / Out of Stock"
          value={`${kpis.lowStockCount} / ${kpis.outOfStockCount}`}
          subtitle={`${kpis.lowStockCount} low stock · ${kpis.outOfStockCount} out of stock`}
          icon={AlertTriangle}
          tone={kpis.outOfStockCount > 0 ? 'red' : 'amber'}
          trend="Below computed Reorder Point (ROP)"
        />
        <StatCard
          title="Expiry Exposure"
          value={formatCurrency(kpis.valueAtExpiryRisk)}
          subtitle={`${kpis.expiredBatchCount} expired · ${kpis.approachingExpiryCount} SKUs ≤30d`}
          icon={ClockAlert}
          tone={kpis.expiredBatchCount > 0 ? 'red' : 'orange'}
          trend={`${formatNumber(kpis.expiringWithin7Units)} units expire within 7 days`}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">30-Day Stock Movement Trend</h3>
              <p className="text-xs text-slate-500">Inbound purchases vs outbound sales vs wastage/expiry</p>
            </div>
            <Link to="/movements" className="text-xs font-semibold text-navy-700 hover:underline flex items-center gap-1">
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={movementTrend}>
                <defs>
                  <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#132446" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#132446" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip contentStyle={{ borderRadius: 12, borderColor: '#cbd5e1', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="outbound" name="Sales (Out)" stroke="#132446" strokeWidth={2} fill="url(#gOut)" />
                <Area type="monotone" dataKey="inbound" name="Receipts (In)" stroke="#10b981" strokeWidth={2} fill="url(#gIn)" />
                <Area type="monotone" dataKey="wastage" name="Wastage / Damage" stroke="#dc2626" strokeWidth={2} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Batch Expiry Profile</h3>
              <p className="text-xs text-slate-500">Active units by remaining shelf life</p>
            </div>
            <Link to="/expiry" className="text-xs font-semibold text-navy-700 hover:underline flex items-center gap-1">
              FEFO <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={expiryBreakdown} dataKey="units" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {expiryBreakdown.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => [`${formatNumber(val)} units`, 'Stock']} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {expiryBreakdown.map((b) => (
              <div key={b.name} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                  {b.name}
                </span>
                <span className="font-bold text-slate-900">{formatNumber(b.units)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Category Valuation & Low Stock */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card p-5">
          <h3 className="text-base font-bold text-slate-900">Valuation by Category</h3>
          <p className="text-xs text-slate-500 mb-4">Usable inventory valued at unit cost</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryValuation} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `$${v}`} />
                <YAxis type="category" dataKey="category" width={108} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip formatter={(v) => [formatCurrency(v), 'Value']} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <Bar dataKey="value" fill="#1f386c" radius={[0, 8, 8, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Low-Stock & Reorder Priority</h3>
              <p className="text-xs text-slate-500">Products requiring automated replenishment review</p>
            </div>
            <Link to="/replenishment" className="btn-primary text-xs py-2 px-3">
              <TrendingUp className="h-3.5 w-3.5" /> Open Engine
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-3">Product</th>
                  <th className="py-2.5 px-3">Stock vs ROP</th>
                  <th className="py-2.5 px-3">Daily Demand</th>
                  <th className="py-2.5 px-3">EOQ</th>
                  <th className="py-2.5 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockProducts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 text-sm">
                      All products are stocked above their Reorder Point.
                    </td>
                  </tr>
                ) : (
                  lowStockProducts.map((p) => (
                    <tr key={p._id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-xs font-mono text-slate-500">{p.sku}</p>
                      </td>
                      <td className="py-3 px-3 w-40">
                        <StockBar usable={p.usableStock} reorderPoint={p.reorderPoint} />
                      </td>
                      <td className="py-3 px-3 text-slate-700 font-medium">{p.avgDailyDemand}/d</td>
                      <td className="py-3 px-3 font-semibold text-navy-900">{p.eoq} {p.unit}</td>
                      <td className="py-3 pl-3 text-right">
                        <Badge tone={p.stockStatus === 'out_of_stock' ? 'red' : 'amber'}>
                          {p.stockStatus === 'out_of_stock' ? 'Out of Stock' : 'Low Stock'}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Alerts */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-navy-800" />
            <h3 className="text-base font-bold text-slate-900">Active Alerts & Notifications</h3>
            <Badge tone="red">{kpis.activeAlerts} Open</Badge>
          </div>
          <Link to="/alerts" className="text-xs font-semibold text-navy-700 hover:underline flex items-center gap-1">
            Manage Alerts <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recentAlerts.slice(0, 6).map((a) => (
            <div
              key={a._id}
              className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                a.severity === 'critical'
                  ? 'bg-red-50/70 border-red-200'
                  : 'bg-amber-50/70 border-amber-200'
              }`}
            >
              <AlertTriangle
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  a.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{a.title}</p>
                <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{a.message}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
