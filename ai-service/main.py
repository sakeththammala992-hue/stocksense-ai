"""
StockSense AI — FastAPI Microservice for Demand Forecasting & Expiry Risk Optimization.
Run locally: uvicorn main:app --host 0.0.0.0 --port 8000 --reload
"""

from typing import Dict, List, Optional
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

from forecaster import generate_demand_forecast
from risk_engine import analyze_expiry_risk
from nvidia_advisor import get_nvidia_config, stream_nemotron_response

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


class ChatMessage(BaseModel):
    role: str
    content: str


class AdvisorRequest(BaseModel):
    messages: List[ChatMessage]
    inventory_context: Optional[str] = None
    enable_thinking: bool = True
    temperature: float = Field(default=1.0, ge=0.0, le=2.0)
    top_p: float = Field(default=0.95, ge=0.0, le=1.0)
    max_tokens: int = Field(default=16384, ge=64, le=16384)


@app.get("/health")
def health_check():
    nv = get_nvidia_config()
    return {
        "status": "ok",
        "service": "StockSense AI Forecasting Engine",
        "version": "1.1.0",
        "models": [
            "Seasonal Ridge Regression",
            "Random Forest Regressor",
            "Seasonal EWMA Baseline",
        ],
        "nvidia_advisor": {
            "configured": nv["configured"],
            "model": nv["model"],
            "base_url": nv["base_url"],
        },
    }


@app.get("/ai/status")
def ai_advisor_status():
    nv = get_nvidia_config()
    return {
        "configured": nv["configured"],
        "model": nv["model"],
        "base_url": nv["base_url"],
        "engine": "python-openai-nvidia",
    }


@app.post("/ai/analyze")
def ai_analyze(req: AdvisorRequest):
    gen = stream_nemotron_response(
        messages=[m.model_dump() for m in req.messages],
        inventory_context=req.inventory_context,
        enable_thinking=req.enable_thinking,
        temperature=req.temperature,
        top_p=req.top_p,
        max_tokens=req.max_tokens,
    )
    return StreamingResponse(gen, media_type="text/event-stream")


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
