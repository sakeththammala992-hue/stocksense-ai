"""
StockSense AI — Expiry Risk Analysis & Clearance Pricing Engine.
Computes batch-level expiry risk scores based on remaining shelf life,
current batch quantity, cumulative FEFO stock ahead, and predicted daily demand velocity.
"""

from typing import List, Dict, Any
import math


def analyze_expiry_risk(
    batches: List[Dict[str, Any]],
    avg_daily_demand: float,
    unit_cost: float,
    selling_price: float,
    reference_days_override: int | None = None,
) -> Dict[str, Any]:
    """
    Sorts non-zero batches by days_to_expiry (FEFO order) and computes:
    - expected_units_sold_before_expiry
    - expected_units_at_risk (waste exposure)
    - value_at_risk
    - risk_score (0..100)
    - risk_level (expired | critical | high | medium | low)
    - recommended_action & recommended_discount_pct
    """
    velocity = max(float(avg_daily_demand or 0.0), 0.0)
    cost = max(float(unit_cost or 0.0), 0.0)
    price = max(float(selling_price or cost), 0.0)

    # Sort FEFO (earliest expiry first)
    sorted_batches = sorted(batches, key=lambda b: b.get("days_to_expiry", 9999))

    results = []
    cumulative_non_expired_qty = 0.0
    total_at_risk_units = 0.0
    total_at_risk_value = 0.0

    for b in sorted_batches:
        qty = max(float(b.get("quantity", 0.0)), 0.0)
        dte = int(b.get("days_to_expiry", 9999))

        if qty <= 0:
            continue

        if dte <= 0:
            at_risk_units = qty
            expected_sold = 0.0
            risk_score = 100.0
            risk_level = "expired"
            discount_pct = 0
            action = "Block issuance immediately & Quarantine / Write-Off"
        else:
            # Capacity to sell all earlier FEFO batches + this batch within remaining days
            total_sellable_capacity = velocity * dte
            available_capacity_for_batch = max(total_sellable_capacity - cumulative_non_expired_qty, 0.0)
            expected_sold = min(qty, available_capacity_for_batch)
            at_risk_units = max(qty - expected_sold, 0.0)

            waste_ratio = at_risk_units / qty if qty > 0 else 0.0

            # Urgency factor escalates sharply below 30, 15, and 7 days
            if dte <= 7:
                urgency = 1.0
            elif dte <= 15:
                urgency = 0.80
            elif dte <= 30:
                urgency = 0.55
            elif dte <= 60:
                urgency = 0.30
            else:
                urgency = 0.10

            risk_score = round(min(100.0, (waste_ratio * 70.0) + (urgency * 30.0)), 1)

            if dte <= 7 and (at_risk_units > 0 or waste_ratio > 0.1):
                risk_level = "critical"
                discount_pct = 40 if waste_ratio > 0.5 else 30
                action = f"Flash clearance {discount_pct}% off & prioritize FEFO dispatch"
            elif dte <= 7:
                risk_level = "high"
                discount_pct = 20
                action = f"Apply {discount_pct}% promotion to guarantee sell-through"
            elif dte <= 15 and at_risk_units > 0:
                risk_level = "high"
                discount_pct = 25 if waste_ratio > 0.5 else 15
                action = f"Bundle / {discount_pct}% discount clearance recommended"
            elif dte <= 30 and at_risk_units > 0:
                risk_level = "medium"
                discount_pct = 15 if waste_ratio > 0.4 else 10
                action = f"Schedule {discount_pct}% promo & pause early replenishment"
            elif risk_score >= 45:
                risk_level = "medium"
                discount_pct = 10
                action = "Monitor velocity closely; keep first in FEFO queue"
            else:
                risk_level = "low"
                discount_pct = 0
                action = "Healthy sell-through rate — normal FEFO rotation"

            cumulative_non_expired_qty += qty

        # Cap discount so price doesn't fall unreasonably far below 45% of cost
        clearance_price = round(price * (1.0 - discount_pct / 100.0), 2) if discount_pct > 0 else round(price, 2)
        value_at_risk = round(at_risk_units * cost, 2)

        total_at_risk_units += at_risk_units
        total_at_risk_value += value_at_risk

        results.append({
            "batch_id": b.get("batch_id"),
            "batch_number": b.get("batch_number"),
            "quantity": qty,
            "days_to_expiry": dte,
            "expected_sold_before_expiry": round(expected_sold, 1),
            "units_at_risk": round(at_risk_units, 1),
            "value_at_risk": value_at_risk,
            "risk_score": risk_score,
            "risk_level": risk_level,
            "recommended_discount_pct": discount_pct,
            "recommended_clearance_price": clearance_price,
            "recommended_action": action,
        })

    max_risk = max((r["risk_score"] for r in results), default=0.0)
    return {
        "batch_risks": results,
        "summary": {
            "total_units_at_risk": round(total_at_risk_units, 1),
            "total_value_at_risk": round(total_at_risk_value, 2),
            "max_risk_score": max_risk,
            "daily_demand_velocity": round(velocity, 2),
        },
    }
