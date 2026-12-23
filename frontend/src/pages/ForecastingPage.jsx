import React, { useEffect, useState } from 'react';
import { Sparkles, TrendingUp, AlertTriangle, Cpu, Calendar } from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../lib/api';
import { formatDate, formatCurrency } from '../lib/format';
import { StatCard } from '../components/StatCard';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';
import { useToast } from '../components/ToastProvider';

export function ForecastingPage() {
  const [products, setProducts] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [horizon, setHorizon] = useState(30);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api
      .get('/products')
      .then((res) => {
        setProducts(res.products);
        if (res.products.length > 0) setSelectedId(res.products[0]._id);
      })
      .catch((err) => toast.error(err.message));
  }, []);

  const runForecast = (prodId = selectedId, h = horizon) => {
    if (!prodId) return;
    setLoading(true);
    api
      .get(`/forecast/product/${prodId}?horizon=${h}`)
      .then(setResult)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (selectedId) runForecast(selectedId, horizon);
  }, [selectedId, horizon]);

  // Combine historical fitted + future forecast for continuous chart
  const combinedSeries = result
    ? [
        ...result.forecast.historical_fitted.map((h) => ({
          date: h.date.slice(5),
          actual: h.actual,
          fitted: h.predicted,
        })),
        ...result.forecast.daily_forecast.map((f) => ({
          date: f.date.slice(5),
          forecast: f.predicted,
          lower: f.lower_bound,
          upper: f.upper_bound,
        })),
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="card p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3 flex-1">
          <div className="min-w-[260px] flex-1 max-w-md">
            <label className="label">Select Product for AI Forecast</label>
            <select className="input py-2" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              {products.map((p) => (
                <option key={p._id} value={p._id}>{p.name} ({p.sku})</option>
              ))}
            </select>
          </div>
          <div className="w-40">
            <label className="label">Horizon</label>
            <select className="input py-2" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
              <option value={14}>14 Days</option>
              <option value={30}>30 Days</option>
              <option value={60}>60 Days</option>
              <option value={90}>90 Days</option>
            </select>
          </div>
          <button className="btn-primary py-2" onClick={() => runForecast()} disabled={loading}>
            <Sparkles className="h-4 w-4" /> Run Forecast
          </button>
        </div>

        {result && (
          <Badge tone={result.forecast.engine === 'python-sklearn' ? 'emerald' : 'amber'}>
            <Cpu className="h-3.5 w-3.5" />
            {result.forecast.engine === 'python-sklearn' ? 'Python Scikit-learn ML' : 'JS Statistical Fallback'}
          </Badge>
        )}
      </div>

      {loading ? (
        <LoadingState label="Training & evaluating demand forecasting models..." />
      ) : result ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Winning Model"
              value={`${result.forecast.metrics.confidence_score}%`}
              subtitle={result.forecast.model_used}
              icon={Cpu}
              tone="navy"
              trend={`MAE ${result.forecast.metrics.mae} · RMSE ${result.forecast.metrics.rmse}`}
            />
            <StatCard
              title="Predicted Daily Demand"
              value={`${result.forecast.avg_daily_forecast}`}
              subtitle={`Historical avg: ${result.forecast.avg_daily_historical}/day`}
              icon={TrendingUp}
              tone="sky"
              trend={`Trend: ${result.forecast.seasonality.trend_label} (${result.forecast.seasonality.monthly_trend_pct}%/mo)`}
            />
            <StatCard
              title="Stockout Projection"
              value={
                result.forecast.stockout_projection.days_until_stockout
                  ? `${result.forecast.stockout_projection.days_until_stockout} days`
                  : 'No Shortage'
              }
              subtitle={
                result.forecast.stockout_projection.estimated_stockout_date
                  ? `Est. date: ${formatDate(result.forecast.stockout_projection.estimated_stockout_date)}`
                  : `Sufficient for ${horizon}d horizon`
              }
              icon={Calendar}
              tone={
                result.forecast.stockout_projection.stockout_risk === 'critical'
                  ? 'red'
                  : result.forecast.stockout_projection.stockout_risk === 'warning'
                  ? 'amber'
                  : 'emerald'
              }
            />
            <StatCard
              title="Optimal Order Qty"
              value={`${result.optimalPurchase.recommendedOrderQty || result.optimalPurchase.eoq.value} ${result.product.unit}`}
              subtitle={result.optimalPurchase.needsReorder ? 'Reorder recommended now' : `EOQ baseline (ROP ${result.optimalPurchase.reorderPoint.value})`}
              icon={AlertTriangle}
              tone={result.optimalPurchase.needsReorder ? 'amber' : 'emerald'}
              trend={`Est. cost: ${formatCurrency((result.optimalPurchase.recommendedOrderQty || result.optimalPurchase.eoq.value) * result.product.unitCost)}`}
            />
          </div>

          {/* Main Actual vs Predicted Chart */}
          <div className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Actual Demand vs Predicted Forecast ({result.product.name})</h3>
                <p className="text-xs text-slate-500">Historical sales overlay with {horizon}-day forecast and 90% confidence interval</p>
              </div>
              <Badge tone="navy">{result.forecast.seasonality.strength} · Peak: {result.forecast.seasonality.peak_day}</Badge>
            </div>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={combinedSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} minTickGap={16} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="upper" name="Upper 90% CI" stroke="none" fill="#93c5fd" fillOpacity={0.3} />
                  <Area type="monotone" dataKey="lower" name="Lower 90% CI" stroke="none" fill="#ffffff" fillOpacity={0.9} />
                  <Line type="monotone" dataKey="actual" name="Actual Sales" stroke="#132446" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="fitted" name="Model Fit" stroke="#64748b" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
                  <Line type="monotone" dataKey="forecast" name="AI Forecast" stroke="#0284c7" strokeWidth={2.5} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Seasonality Profile */}
            <div className="card p-5">
              <h3 className="text-base font-bold text-slate-900">Day-of-Week Seasonality Pattern</h3>
              <p className="text-xs text-slate-500 mb-4">
                Peak day: <b>{result.forecast.seasonality.peak_day}</b> · Lowest day: <b>{result.forecast.seasonality.low_day}</b>
              </p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.forecast.seasonality.day_of_week_profile}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                    <Bar dataKey="avg_demand" name="Avg Daily Demand" fill="#1f386c" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Model Benchmark Table + Weekly Summary */}
            <div className="card p-5 space-y-5">
              <div>
                <h3 className="text-base font-bold text-slate-900 mb-2">Model Accuracy Comparison (Holdout Validation)</h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left uppercase text-slate-500">
                      <th className="py-2">Model</th>
                      <th className="py-2 text-right">MAE</th>
                      <th className="py-2 text-right">RMSE</th>
                      <th className="py-2 text-right">MAPE</th>
                      <th className="py-2 text-right">R²</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.forecast.model_comparison.map((m) => (
                      <tr key={m.key} className={m.model === result.forecast.model_used ? 'bg-sky-50/70 font-semibold' : ''}>
                        <td className="py-2 pr-2">{m.model} {m.model === result.forecast.model_used && <Badge tone="sky" className="ml-1">Winner</Badge>}</td>
                        <td className="py-2 text-right">{m.mae}</td>
                        <td className="py-2 text-right">{m.rmse}</td>
                        <td className="py-2 text-right">{m.mape}%</td>
                        <td className="py-2 text-right">{m.r2}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2">Weekly & Monthly Demand Forecast</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {result.forecast.weekly_forecast.slice(0, 4).map((w) => (
                    <div key={w.period} className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center">
                      <p className="text-[10px] font-bold uppercase text-slate-500">{w.period}</p>
                      <p className="text-base font-bold text-navy-900">{w.predicted_total}</p>
                      <p className="text-[10px] text-slate-400">{w.start_date.slice(5)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
