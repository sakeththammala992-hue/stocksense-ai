/**
 * Client for Python FastAPI AI Forecasting Microservice.
 * Automatically falls back to a mathematically sound JavaScript Seasonal EWMA + Linear Trend
 * forecaster if the Python service is temporarily offline, transparently reporting which engine ran.
 */

const env = require('../config/env');
const { round } = require('../utils/calculations');

async function checkAiHealth() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${env.AI_SERVICE_URL}/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return { online: false, status: res.status };
    const data = await res.json();
    return { online: true, ...data };
  } catch {
    return { online: false, service: 'JS Statistical Fallback Active' };
  }
}

function jsStatisticalForecast({
  productId,
  productName,
  history,
  horizonDays = 30,
  currentStock = 0,
  leadTimeDays = 7,
  safetyStock = 0,
  expiringWithinHorizon = 0,
}) {
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const vals = sorted.map((h) => Math.max(0, Number(h.quantity) || 0));
  const n = vals.length;
  const mean = n > 0 ? vals.reduce((s, v) => s + v, 0) / n : 1;
  const variance = n > 1 ? vals.reduce((s, v) => s + (v - mean) ** 2, 0) / n : (mean * 0.25) ** 2;
  const std = Math.sqrt(variance);

  // Day-of-week seasonal indices
  const dowSums = Array(7).fill(0);
  const dowCounts = Array(7).fill(0);
  sorted.forEach((h) => {
    const d = new Date(`${h.date}T00:00:00Z`).getUTCDay();
    dowSums[d] += Math.max(0, Number(h.quantity) || 0);
    dowCounts[d] += 1;
  });
  const dowNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dowFactors = dowSums.map((s, i) => (dowCounts[i] > 0 && mean > 0 ? s / dowCounts[i] / mean : 1));

  // Linear trend
  let slope = 0;
  if (n >= 7) {
    const xMean = (n - 1) / 2;
    let num = 0;
    let den = 0;
    vals.forEach((y, x) => {
      num += (x - xMean) * (y - mean);
      den += (x - xMean) ** 2;
    });
    slope = den > 0 ? num / den : 0;
  }

  // EWMA level
  const alpha = 0.2;
  let ewma = vals[0] ?? mean;
  const fitted = vals.map((v, idx) => {
    const pred = Math.max(0, ewma);
    ewma = alpha * v + (1 - alpha) * ewma;
    return { date: sorted[idx].date, actual: round(v, 2), predicted: round(pred, 2) };
  });

  // Simple holdout error estimate on last 14 days
  const evalSlice = fitted.slice(Math.max(0, n - 14));
  const mae =
    evalSlice.length > 0
      ? evalSlice.reduce((s, r) => s + Math.abs(r.actual - r.predicted), 0) / evalSlice.length
      : std * 0.6;
  const rmse =
    evalSlice.length > 0
      ? Math.sqrt(evalSlice.reduce((s, r) => s + (r.actual - r.predicted) ** 2, 0) / evalSlice.length)
      : std * 0.75;
  const nonzero = evalSlice.filter((r) => r.actual > 0);
  const mape =
    nonzero.length > 0
      ? (nonzero.reduce((s, r) => s + Math.abs((r.actual - r.predicted) / r.actual), 0) / nonzero.length) * 100
      : 18;

  const lastDate = sorted.length > 0 ? new Date(`${sorted[sorted.length - 1].date}T00:00:00Z`) : new Date();
  const dailyForecast = [];
  let remainingStock = Number(currentStock) || 0;
  let stockoutDate = null;
  let daysUntilStockout = null;
  let belowSafetyDate = null;

  for (let i = 1; i <= horizonDays; i += 1) {
    const dt = new Date(lastDate.getTime() + i * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay();
    const base = Math.max(0.2, ewma + slope * i * 0.35);
    const pred = Math.max(0, base * dowFactors[dow]);
    const margin = 1.645 * Math.max(rmse, 0.5) * Math.sqrt(1 + i * 0.02);

    dailyForecast.push({
      date: iso,
      predicted: round(pred, 2),
      lower_bound: round(Math.max(0, pred - margin), 2),
      upper_bound: round(pred + margin, 2),
    });

    remainingStock -= pred;
    if (!belowSafetyDate && remainingStock <= safetyStock) belowSafetyDate = iso;
    if (!stockoutDate && remainingStock <= 0) {
      stockoutDate = iso;
      daysUntilStockout = i;
    }
  }

  const weeklyForecast = [];
  for (let i = 0; i < dailyForecast.length; i += 7) {
    const chunk = dailyForecast.slice(i, i + 7);
    weeklyForecast.push({
      period: `Week ${weeklyForecast.length + 1}`,
      start_date: chunk[0].date,
      end_date: chunk[chunk.length - 1].date,
      predicted_total: round(chunk.reduce((s, c) => s + c.predicted, 0), 1),
      lower_total: round(chunk.reduce((s, c) => s + c.lower_bound, 0), 1),
      upper_total: round(chunk.reduce((s, c) => s + c.upper_bound, 0), 1),
    });
  }

  const monthBuckets = {};
  dailyForecast.forEach((d) => {
    const ym = d.date.slice(0, 7);
    if (!monthBuckets[ym]) monthBuckets[ym] = [];
    monthBuckets[ym].push(d);
  });
  const monthlyForecast = Object.entries(monthBuckets).map(([period, items]) => ({
    period,
    days_covered: items.length,
    predicted_total: round(items.reduce((s, c) => s + c.predicted, 0), 1),
    lower_total: round(items.reduce((s, c) => s + c.lower_bound, 0), 1),
    upper_total: round(items.reduce((s, c) => s + c.upper_bound, 0), 1),
  }));

  const dowOrder = [1, 2, 3, 4, 5, 6, 0];
  const dayOfWeekProfile = dowOrder.map((idx) => ({
    day: dowNames[idx],
    avg_demand: round(dowCounts[idx] > 0 ? dowSums[idx] / dowCounts[idx] : mean, 2),
    seasonal_index: round(dowFactors[idx], 2),
  }));
  const maxIdx = Math.max(...dowFactors);
  const minIdx = Math.min(...dowFactors);
  const spread = maxIdx - minIdx;
  const peakDay = dayOfWeekProfile.reduce((a, b) => (b.avg_demand > a.avg_demand ? b : a)).day;
  const lowDay = dayOfWeekProfile.reduce((a, b) => (b.avg_demand < a.avg_demand ? b : a)).day;
  const monthlyPct = mean > 0 ? ((slope * 30) / mean) * 100 : 0;

  const avgDailyForecast = dailyForecast.reduce((s, c) => s + c.predicted, 0) / dailyForecast.length;
  const ltDemand = dailyForecast.slice(0, leadTimeDays).reduce((s, c) => s + c.predicted, 0);
  const horizonTotal = dailyForecast.reduce((s, c) => s + c.predicted, 0);
  const usableAdj = Math.max(0, currentStock - expiringWithinHorizon * 0.5);

  return {
    engine: 'js-statistical-fallback',
    product_id: String(productId),
    product_name: productName,
    model_used: 'Seasonal EWMA + Trend (JS Fallback)',
    model_comparison: [
      { model: 'Seasonal EWMA + Trend (JS Fallback)', key: 'ewma_js', mae: round(mae, 2), rmse: round(rmse, 2), mape: round(mape, 1), r2: 0 },
    ],
    metrics: {
      mae: round(mae, 2),
      rmse: round(rmse, 2),
      mape: round(mape, 1),
      r2: 0,
      confidence_score: round(Math.max(45, Math.min(92, (1 - Math.min(rmse / Math.max(mean, 0.5), 0.7) * 0.65) * 100)), 1),
      total_history_days: n,
    },
    seasonality: {
      strength: spread >= 0.35 ? 'Strong Weekly Seasonality' : spread >= 0.15 ? 'Moderate Weekly Seasonality' : 'Stable / Low Seasonality',
      spread_ratio: round(spread, 3),
      trend_label: monthlyPct > 8 ? 'Rising' : monthlyPct < -8 ? 'Declining' : 'Steady',
      trend_slope_per_day: round(slope, 3),
      monthly_trend_pct: round(monthlyPct, 1),
      peak_day: peakDay,
      low_day: lowDay,
      day_of_week_profile: dayOfWeekProfile,
    },
    historical_fitted: fitted.slice(-60),
    daily_forecast: dailyForecast,
    weekly_forecast: weeklyForecast,
    monthly_forecast: monthlyForecast,
    avg_daily_forecast: round(avgDailyForecast, 2),
    avg_daily_historical: round(mean, 2),
    demand_std_dev: round(std, 2),
    stockout_projection: {
      starting_stock: round(currentStock, 1),
      usable_stock_adjusted: round(usableAdj, 1),
      lead_time_demand: round(ltDemand, 1),
      horizon_total_demand: round(horizonTotal, 1),
      projected_shortage_units: round(Math.max(0, horizonTotal + safetyStock - usableAdj), 1),
      days_until_stockout: daysUntilStockout,
      estimated_stockout_date: stockoutDate,
      below_safety_date: belowSafetyDate,
      stockout_risk:
        daysUntilStockout !== null && daysUntilStockout <= leadTimeDays
          ? 'critical'
          : daysUntilStockout !== null && daysUntilStockout <= leadTimeDays * 2
          ? 'warning'
          : 'healthy',
    },
  };
}

async function runForecast(payload) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(`${env.AI_SERVICE_URL}/forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: String(payload.productId),
        product_name: payload.productName,
        history: payload.history,
        horizon_days: payload.horizonDays || 30,
        current_stock: payload.currentStock || 0,
        lead_time_days: payload.leadTimeDays || 7,
        safety_stock: payload.safetyStock || 0,
        expiring_within_horizon: payload.expiringWithinHorizon || 0,
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`AI service HTTP ${res.status}`);
    const data = await res.json();
    return { engine: 'python-sklearn', ...data };
  } catch {
    return jsStatisticalForecast(payload);
  }
}

module.exports = { checkAiHealth, runForecast };
