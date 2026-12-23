"""
StockSense AI — FastAPI Microservice for Demand Forecasting & Expiry Risk Optimization.
Run locally: uvicorn main:app --host 0.0.0.0 --port 8000 --reload
"""

from typing import List, Optional
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from forecaster import generate_demand_forecast
from risk_engine import analyze_expiry_risk

app = FastAPI(
    title="StockSense AI Forecasting Engine",
    version="1.0.0",
    description="AI/ML demand forecasting, seasonality analysis, and expiry risk scoring microservice.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class HistoryPoint(BaseModel):
    date: str
    quantity: float = Field(ge=0)


class ForecastRequest(BaseModel):
    product_id: Optional[str] = None
    product_name: Optional[str] = None
    history: List[HistoryPoint]
    horizon_days: int = Field(default=30, ge=7, le=120)
    current_stock: float = Field(default=0.0, ge=0)
    lead_time_days: int = Field(default=7, ge=1, le=180)
    safety_stock: float = Field(default=0.0, ge=0)
    expiring_within_horizon: float = Field(default=0.0, ge=0)


class BatchRiskInput(BaseModel):
    batch_id: Optional[str] = None
    batch_number: str
    quantity: float = Field(ge=0)
    days_to_expiry: int


class ExpiryRiskRequest(BaseModel):
    product_id: Optional[str] = None
    batches: List[BatchRiskInput]
    avg_daily_demand: float = Field(default=1.0, ge=0)
    unit_cost: float = Field(default=0.0, ge=0)
    selling_price: float = Field(default=0.0, ge=0)


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "StockSense AI Forecasting Engine",
        "version": "1.0.0",
        "models": [
            "Seasonal Ridge Regression",
            "Random Forest Regressor",
            "Seasonal EWMA Baseline",
        ],
    }


@app.post("/forecast")
def forecast_product(req: ForecastRequest):
    result = generate_demand_forecast(
        history=[h.model_dump() for h in req.history],
        horizon_days=req.horizon_days,
        current_stock=req.current_stock,
        lead_time_days=req.lead_time_days,
        safety_stock=req.safety_stock,
        expiring_within_horizon=req.expiring_within_horizon,
    )
    return {
        "product_id": req.product_id,
        "product_name": req.product_name,
        **result,
    }


@app.post("/expiry-risk")
def expiry_risk(req: ExpiryRiskRequest):
    result = analyze_expiry_risk(
        batches=[b.model_dump() for b in req.batches],
        avg_daily_demand=req.avg_daily_demand,
        unit_cost=req.unit_cost,
        selling_price=req.selling_price,
    )
    return {
        "product_id": req.product_id,
        **result,
    }
