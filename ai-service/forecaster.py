"""
StockSense AI — Machine Learning & Statistical Demand Forecasting Engine.
Uses Pandas, NumPy, and Scikit-learn to evaluate multiple models:
  1. Ridge Regression with Fourier Seasonality + Trend + Day-of-Week + Lag Features
  2. Random Forest Regressor with Calendar + Rolling Mean + Lag Features
  3. Exponentially Weighted Moving Average (Seasonal EWMA baseline)

Selects the best-performing model via chronological holdout validation (MAE / RMSE / MAPE / R2)
and produces daily, weekly, and monthly forecasts with 90% prediction intervals.
"""

from __future__ import annotations

from typing import List, Dict, Any
from datetime import datetime, timedelta
import math

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def _safe_mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    mask = y_true > 0
    if not np.any(mask):
        return 0.0
    return float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0)


def _build_time_features(dates: pd.Series, origin_ord: int) -> pd.DataFrame:
    """Build deterministic calendar, trend, and Fourier seasonal features."""
    dt = pd.to_datetime(dates)
    t = (dt.map(pd.Timestamp.toordinal) - origin_ord).astype(float)
    dow = dt.dt.dayofweek.astype(float)
    doy = dt.dt.dayofyear.astype(float)

    df = pd.DataFrame({
        "t": t,
        "dow_sin1": np.sin(2.0 * np.pi * dow / 7.0),
        "dow_cos1": np.cos(2.0 * np.pi * dow / 7.0),
        "dow_sin2": np.sin(4.0 * np.pi * dow / 7.0),
        "dow_cos2": np.cos(4.0 * np.pi * dow / 7.0),
        "yr_sin1": np.sin(2.0 * np.pi * doy / 365.25),
        "yr_cos1": np.cos(2.0 * np.pi * doy / 365.25),
        "is_weekend": (dt.dt.dayofweek >= 5).astype(float),
        "month": dt.dt.month.astype(float),
    })
    return df


def _build_rf_features(series_df: pd.DataFrame, origin_ord: int) -> pd.DataFrame:
    base = _build_time_features(series_df["date"], origin_ord)
    y = series_df["quantity"].astype(float)
    base["lag_1"] = y.shift(1).bfill().values
    base["lag_7"] = y.shift(7).bfill().values
    base["rolling_7"] = y.shift(1).rolling(7, min_periods=1).mean().bfill().values
    base["rolling_14"] = y.shift(1).rolling(14, min_periods=1).mean().bfill().values
    return base


def _detect_seasonality(df: pd.DataFrame) -> Dict[str, Any]:
    """Detect day-of-week and monthly seasonality patterns from historical demand."""
    dt = pd.to_datetime(df["date"])
    qty = df["quantity"].astype(float)
    overall_mean = float(qty.mean()) if len(qty) > 0 else 0.0

    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    dow_means = qty.groupby(dt.dt.dayofweek).mean()
    dow_profile = []
    for d in range(7):
        val = float(dow_means.get(d, overall_mean))
        idx = (val / overall_mean) if overall_mean > 0 else 1.0
        dow_profile.append({
            "day": day_names[d],
            "avg_demand": round(val, 2),
            "seasonal_index": round(idx, 2),
        })

    if overall_mean > 0 and len(dow_means) >= 5:
        spread = (float(dow_means.max()) - float(dow_means.min())) / overall_mean
    else:
        spread = 0.0

    if spread >= 0.35:
        strength = "Strong Weekly Seasonality"
    elif spread >= 0.15:
        strength = "Moderate Weekly Seasonality"
    else:
        strength = "Stable / Low Seasonality"

    # Linear trend slope (units per day)
    x = np.arange(len(qty), dtype=float)
    if len(qty) >= 7:
        slope = float(np.polyfit(x, qty.values, 1)[0])
    else:
        slope = 0.0

    if overall_mean > 0:
        monthly_pct_change = (slope * 30.0 / overall_mean) * 100.0
    else:
        monthly_pct_change = 0.0

    if monthly_pct_change > 8:
        trend_label = "Rising"
    elif monthly_pct_change < -8:
        trend_label = "Declining"
    else:
        trend_label = "Steady"

    peak_day = max(dow_profile, key=lambda r: r["avg_demand"])["day"] if dow_profile else "N/A"
    low_day = min(dow_profile, key=lambda r: r["avg_demand"])["day"] if dow_profile else "N/A"

    return {
        "strength": strength,
        "spread_ratio": round(spread, 3),
        "trend_label": trend_label,
        "trend_slope_per_day": round(slope, 3),
        "monthly_trend_pct": round(monthly_pct_change, 1),
        "peak_day": peak_day,
        "low_day": low_day,
        "day_of_week_profile": dow_profile,
    }


def generate_demand_forecast(
    history: List[Dict[str, Any]],
    horizon_days: int = 30,
    current_stock: float = 0.0,
    lead_time_days: int = 7,
    safety_stock: float = 0.0,
    expiring_within_horizon: float = 0.0,
) -> Dict[str, Any]:
    """
    Accepts historical records [{date: 'YYYY-MM-DD', quantity: number}]
    and returns full model comparison, backtest fitted values, future forecasts
    (daily, weekly, monthly), seasonality insights, and stockout projection.
    """
    horizon_days = max(7, min(int(horizon_days), 120))

    if not history or len(history) < 3:
        # Insufficient history — clean fallback average
        avg_val = float(np.mean([h.get("quantity", 0) for h in history])) if history else 1.0
        avg_val = max(avg_val, 0.5)
        start_dt = datetime.utcnow().date() + timedelta(days=1)
        daily_forecast = []
        for i in range(horizon_days):
            d = start_dt + timedelta(days=i)
            daily_forecast.append({
                "date": d.isoformat(),
                "predicted": round(avg_val, 2),
                "lower_bound": round(max(0.0, avg_val * 0.7), 2),
                "upper_bound": round(avg_val * 1.3, 2),
            })
        return {
            "model_used": "Baseline Mean (Insufficient History)",
            "model_comparison": [],
            "metrics": {"mae": 0.0, "rmse": 0.0, "mape": 0.0, "r2": 0.0, "confidence_score": 55.0},
            "seasonality": {
                "strength": "Insufficient Data",
                "spread_ratio": 0.0,
                "trend_label": "Steady",
                "trend_slope_per_day": 0.0,
                "monthly_trend_pct": 0.0,
                "peak_day": "N/A",
                "low_day": "N/A",
                "day_of_week_profile": [],
            },
            "historical_fitted": [
                {"date": h["date"], "actual": float(h["quantity"]), "predicted": round(avg_val, 2)}
                for h in history
            ],
            "daily_forecast": daily_forecast,
            "weekly_forecast": _aggregate_weekly(daily_forecast),
            "monthly_forecast": _aggregate_monthly(daily_forecast),
            "avg_daily_forecast": round(avg_val, 2),
            "avg_daily_historical": round(avg_val, 2),
            "demand_std_dev": round(avg_val * 0.25, 2),
            "stockout_projection": _project_stockout(daily_forecast, current_stock, lead_time_days, safety_stock, expiring_within_horizon),
        }

    # Build continuous daily time series filling missing days with 0
    raw_df = pd.DataFrame(history)
    raw_df["date"] = pd.to_datetime(raw_df["date"]).dt.normalize()
    raw_df["quantity"] = pd.to_numeric(raw_df["quantity"], errors="coerce").fillna(0.0).clip(lower=0.0)
    daily_df = raw_df.groupby("date", as_index=False)["quantity"].sum().sort_values("date")

    full_idx = pd.date_range(daily_df["date"].min(), daily_df["date"].max(), freq="D")
    daily_df = daily_df.set_index("date").reindex(full_idx, fill_value=0.0).rename_axis("date").reset_index()

    n = len(daily_df)
    origin_ord = daily_df["date"].min().toordinal()
    y_all = daily_df["quantity"].astype(float).values

    # Chronological holdout split (last ~20%, bounded 7..21 days)
    if n >= 28:
        test_size = max(7, min(21, n // 5))
    elif n >= 14:
        test_size = max(4, n // 4)
    else:
        test_size = max(2, n // 3)
    train_size = n - test_size

    X_time_all = _build_time_features(daily_df["date"], origin_ord)
    X_rf_all = _build_rf_features(daily_df, origin_ord)

    y_train, y_test = y_all[:train_size], y_all[train_size:]

    candidates = []

    # Model 1: Ridge Regression with Fourier Seasonality
    ridge = Ridge(alpha=5.0)
    ridge.fit(X_time_all.iloc[:train_size], y_train)
    ridge_pred_test = np.clip(ridge.predict(X_time_all.iloc[train_size:]), 0.0, None)
    candidates.append({
        "name": "Seasonal Ridge Regression",
        "key": "ridge",
        "y_pred_test": ridge_pred_test,
    })

    # Model 2: Random Forest Regressor (lag + calendar + rolling stats)
    rf = RandomForestRegressor(
        n_estimators=80,
        max_depth=6,
        min_samples_leaf=2,
        random_state=42,
    )
    rf.fit(X_rf_all.iloc[:train_size], y_train)
    rf_pred_test = np.clip(rf.predict(X_rf_all.iloc[train_size:]), 0.0, None)
    candidates.append({
        "name": "Random Forest Regressor",
        "key": "rf",
        "y_pred_test": rf_pred_test,
    })

    # Model 3: Seasonal Exponentially Weighted Moving Average (EWMA)
    span = min(14, max(5, train_size // 3))
    ewma_val = float(pd.Series(y_train).ewm(span=span, adjust=False).mean().iloc[-1])
    dow_train = daily_df["date"].iloc[:train_size].dt.dayofweek.values
    dow_test = daily_df["date"].iloc[train_size:].dt.dayofweek.values
    train_mean = float(np.mean(y_train)) if np.mean(y_train) > 0 else 1.0
    dow_factors = {}
    for d in range(7):
        vals = y_train[dow_train == d]
        dow_factors[d] = (float(np.mean(vals)) / train_mean) if len(vals) > 0 and train_mean > 0 else 1.0
    ewma_pred_test = np.clip(np.array([ewma_val * dow_factors.get(int(d), 1.0) for d in dow_test]), 0.0, None)
    candidates.append({
        "name": "Seasonal EWMA Baseline",
        "key": "ewma",
        "y_pred_test": ewma_pred_test,
    })

    # Evaluate candidates
    model_comparison = []
    for c in candidates:
        pred = c["y_pred_test"]
        mae = float(mean_absolute_error(y_test, pred))
        rmse = float(math.sqrt(mean_squared_error(y_test, pred)))
        mape = _safe_mape(y_test, pred)
        r2 = float(r2_score(y_test, pred)) if len(y_test) >= 2 and np.var(y_test) > 1e-9 else 0.0
        model_comparison.append({
            "model": c["name"],
            "key": c["key"],
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "mape": round(mape, 1),
            "r2": round(max(-1.0, min(1.0, r2)), 3),
        })

    # Choose lowest RMSE model
    best_entry = min(model_comparison, key=lambda m: m["rmse"])
    best_key = best_entry["key"]
    residual_std = max(best_entry["rmse"], float(np.std(y_all)) * 0.35, 0.5)

    # Fit winner on full dataset & generate future forecast
    last_date = daily_df["date"].max()
    future_dates = pd.date_range(last_date + timedelta(days=1), periods=horizon_days, freq="D")

    # Compute fitted values for chart overlay (last 60 days for crisp rendering)
    hist_tail_start = max(0, n - 60)

    if best_key == "ridge":
        final_model = Ridge(alpha=5.0)
        final_model.fit(X_time_all, y_all)
        fitted_all = np.clip(final_model.predict(X_time_all), 0.0, None)
        X_future = _build_time_features(pd.Series(future_dates), origin_ord)
        future_preds = np.clip(final_model.predict(X_future), 0.0, None)
    elif best_key == "rf":
        final_model = RandomForestRegressor(
            n_estimators=100,
            max_depth=6,
            min_samples_leaf=2,
            random_state=42,
        )
        final_model.fit(X_rf_all, y_all)
        fitted_all = np.clip(final_model.predict(X_rf_all), 0.0, None)
        # Iterative multi-step prediction
        rolling_series = list(y_all)
        future_preds_list = []
        for fd in future_dates:
            dt_s = pd.Series([fd])
            row = _build_time_features(dt_s, origin_ord)
            row["lag_1"] = rolling_series[-1] if len(rolling_series) >= 1 else 0.0
            row["lag_7"] = rolling_series[-7] if len(rolling_series) >= 7 else rolling_series[-1]
            row["rolling_7"] = float(np.mean(rolling_series[-7:]))
            row["rolling_14"] = float(np.mean(rolling_series[-14:]))
            p = float(max(0.0, final_model.predict(row)[0]))
            future_preds_list.append(p)
            rolling_series.append(p)
        future_preds = np.array(future_preds_list)
    else:
        # Full Seasonal EWMA
        span_full = min(14, max(5, n // 3))
        ewma_full = float(pd.Series(y_all).ewm(span=span_full, adjust=False).mean().iloc[-1])
        all_mean = float(np.mean(y_all)) if np.mean(y_all) > 0 else 1.0
        dow_all = daily_df["date"].dt.dayofweek.values
        full_dow_factors = {}
        for d in range(7):
            vals = y_all[dow_all == d]
            full_dow_factors[d] = (float(np.mean(vals)) / all_mean) if len(vals) > 0 and all_mean > 0 else 1.0
        fitted_all = np.clip(
            pd.Series(y_all).ewm(span=span_full, adjust=False).mean().values,
            0.0,
            None,
        )
        future_preds = np.clip(
            np.array([ewma_full * full_dow_factors.get(int(fd.dayofweek), 1.0) for fd in future_dates]),
            0.0,
            None,
        )

    # Prediction interval expands slightly with horizon (1.645 ≈ 90% CI)
    daily_forecast = []
    for i, fd in enumerate(future_dates):
        pred_val = float(future_preds[i])
        margin = 1.645 * residual_std * math.sqrt(1.0 + i * 0.025)
        daily_forecast.append({
            "date": fd.strftime("%Y-%m-%d"),
            "predicted": round(pred_val, 2),
            "lower_bound": round(max(0.0, pred_val - margin), 2),
            "upper_bound": round(pred_val + margin, 2),
        })

    historical_fitted = [
        {
            "date": daily_df["date"].iloc[i].strftime("%Y-%m-%d"),
            "actual": round(float(y_all[i]), 2),
            "predicted": round(float(fitted_all[i]), 2),
        }
        for i in range(hist_tail_start, n)
    ]

    seasonality = _detect_seasonality(daily_df)
    avg_hist = float(np.mean(y_all))
    avg_fcst = float(np.mean(future_preds))
    demand_std = float(np.std(y_all))

    # Normalized confidence score (0-99)
    nrmse = (best_entry["rmse"] / avg_hist) if avg_hist > 0 else 1.0
    confidence = round(max(35.0, min(97.0, (1.0 - min(nrmse, 0.85) * 0.7) * 100.0)), 1)

    stockout_projection = _project_stockout(
        daily_forecast=daily_forecast,
        current_stock=current_stock,
        lead_time_days=lead_time_days,
        safety_stock=safety_stock,
        expiring_within_horizon=expiring_within_horizon,
    )

    return {
        "model_used": best_entry["model"],
        "model_comparison": model_comparison,
        "metrics": {
            **best_entry,
            "confidence_score": confidence,
            "training_days": train_size,
            "validation_days": test_size,
            "total_history_days": n,
        },
        "seasonality": seasonality,
        "historical_fitted": historical_fitted,
        "daily_forecast": daily_forecast,
        "weekly_forecast": _aggregate_weekly(daily_forecast),
        "monthly_forecast": _aggregate_monthly(daily_forecast),
        "avg_daily_forecast": round(avg_fcst, 2),
        "avg_daily_historical": round(avg_hist, 2),
        "demand_std_dev": round(demand_std, 2),
        "stockout_projection": stockout_projection,
    }


def _aggregate_weekly(daily_forecast: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    weeks = []
    for idx in range(0, len(daily_forecast), 7):
        chunk = daily_forecast[idx : idx + 7]
        if not chunk:
            continue
        weeks.append({
            "period": f"Week {len(weeks) + 1}",
            "start_date": chunk[0]["date"],
            "end_date": chunk[-1]["date"],
            "predicted_total": round(sum(c["predicted"] for c in chunk), 1),
            "lower_total": round(sum(c["lower_bound"] for c in chunk), 1),
            "upper_total": round(sum(c["upper_bound"] for c in chunk), 1),
        })
    return weeks


def _aggregate_monthly(daily_forecast: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    buckets: Dict[str, List[Dict[str, Any]]] = {}
    for item in daily_forecast:
        ym = item["date"][:7]
        buckets.setdefault(ym, []).append(item)
    return [
        {
            "period": ym,
            "days_covered": len(items),
            "predicted_total": round(sum(c["predicted"] for c in items), 1),
            "lower_total": round(sum(c["lower_bound"] for c in items), 1),
            "upper_total": round(sum(c["upper_bound"] for c in items), 1),
        }
        for ym, items in buckets.items()
    ]


def _project_stockout(
    daily_forecast: List[Dict[str, Any]],
    current_stock: float,
    lead_time_days: int,
    safety_stock: float,
    expiring_within_horizon: float,
) -> Dict[str, Any]:
    usable_stock = max(0.0, float(current_stock) - max(0.0, float(expiring_within_horizon) * 0.5))
    remaining = float(current_stock)
    stockout_date = None
    days_until_stockout = None
    below_safety_date = None

    for idx, d in enumerate(daily_forecast, start=1):
        remaining -= d["predicted"]
        if below_safety_date is None and remaining <= safety_stock:
            below_safety_date = d["date"]
        if stockout_date is None and remaining <= 0:
            stockout_date = d["date"]
            days_until_stockout = idx

    total_horizon_demand = sum(d["predicted"] for d in daily_forecast)
    lt_demand = sum(d["predicted"] for d in daily_forecast[: max(1, lead_time_days)])
    shortfall = max(0.0, total_horizon_demand + safety_stock - usable_stock)

    return {
        "starting_stock": round(float(current_stock), 1),
        "usable_stock_adjusted": round(usable_stock, 1),
        "lead_time_demand": round(lt_demand, 1),
        "horizon_total_demand": round(total_horizon_demand, 1),
        "projected_shortage_units": round(shortfall, 1),
        "days_until_stockout": days_until_stockout,
        "estimated_stockout_date": stockout_date,
        "below_safety_date": below_safety_date,
        "stockout_risk": (
            "critical"
            if (days_until_stockout is not None and days_until_stockout <= lead_time_days)
            else "warning"
            if (days_until_stockout is not None and days_until_stockout <= lead_time_days * 2)
            else "healthy"
        ),
    }
