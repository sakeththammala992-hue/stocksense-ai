# Deployment, GitHub Setup & Presentation Guide

## 1. GitHub Repository Setup

```powershell
git init
git add .
git commit -m "feat: initial release of StockSense AI inventory & expiry control engine"
git branch -M main
git remote add origin https://github.com/<your-username>/stocksense-ai.git
git push -u origin main
```

## 2. Docker Compose Deployment (One Command)

```bash
docker compose up --build
```
Starts MongoDB, Python FastAPI AI Service (`:8000`), Node.js Express Backend (`:5000`), and React Frontend (`:5173`).

## 3. Cloud Production Deployment

| Component | Recommended Host | Key Env Vars |
|---|---|---|
| Database | MongoDB Atlas (Free M0 / Shared) | `MONGO_URI=mongodb+srv://...` |
| AI Service (`ai-service/`) | Render / Railway / Fly.io (Python) | Start: `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Backend (`backend/`) | Render / Railway (Node.js) | `MONGO_URI`, `JWT_SECRET`, `AI_SERVICE_URL`, `FRONTEND_URL` |
| Frontend (`frontend/`) | Vercel / Netlify (Vite) | `VITE_API_URL=https://your-backend.onrender.com/api` |

## 4. Presentation & Demo Walkthrough Checklist

1. **Login Screen** — Highlight role-based access (`Admin`, `Inventory Manager`, `Staff`, `Viewer`) and click Admin quick-fill.
2. **Executive Dashboard** — Show live KPIs, Sample vs. Live badge, AI Engine status, 30-day stock trend, and expiry donut chart.
3. **Products & Batches** — Open a product's **Barcode & QR Code** modal and **Batch Manager**; demo CSV export.
4. **Expiry & FEFO Control** — Run the **FEFO Simulator** on `Organic Whole Milk (1L)` to demonstrate **expired batch blocking** (`MLK-2612-A`), then apply a clearance discount on an expiring batch.
5. **Replenishment Engine** — Expand a product row to walk through the exact **Safety Stock**, **ROP**, and **EOQ** formulas, notice **Shelf-Life Capping** on perishables, and click **Order** to generate a real Purchase Order.
6. **AI Forecasting** — Select a SKU, show **Model Accuracy Comparison** (Ridge vs Random Forest vs EWMA), seasonality bar chart, 90% CI band, and projected stockout date.
7. **Purchase Orders** — Receive the generated PO and verify new batches automatically appear in inventory.
8. **Reports** — Export a branded **PDF** and **CSV** report.
9. **Settings** — Show DB/AI status, RBAC role table, and Sample Data cleanup button.
