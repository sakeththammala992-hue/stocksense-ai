# StockSense AI — Inventory Replenishment & Expiry-Aware Stock Control Engine

An enterprise-grade, AI-powered inventory management platform built to **prevent stockouts**, **minimize expiry wastage**, enforce **FEFO (First Expiry, First Out)** rotation, **forecast product demand** with Scikit-learn machine learning, and **automate optimal replenishment quantities** (Safety Stock, ROP, EOQ).

---

## Key Capabilities

- **Executive Inventory Dashboard** — Live KPIs, total inventory valuation (cost & retail), low/out-of-stock alerts, expiry buckets, 30-day stock movement trends, category valuation, and clear **Sample vs. Live data mode** status badge.
- **Product, Batch & Barcode/QR Management** — Full CRUD for products & batches, manufacturing/expiry tracking, real **SVG Code-128-style Barcode & QR Code** printable labels, CSV **import & export**.
- **Expiry-Aware Stock Control & FEFO Engine** — Tracks expired, `≤7d`, `≤15d`, and `≤30d` batches; scores expiry risk from remaining shelf life & sales velocity; recommends clearance discounts; **strictly blocks expired batches** during stock issue; interactive FEFO allocation simulator & dispatcher.
- **Intelligent Replenishment Engine** — Transparent, auditable math displaying **inputs, formulas, and results** for **Safety Stock**, **Reorder Point (ROP)**, **Economic Order Quantity (EOQ)**, and **shelf-life-capped replenishment orders**, plus one-click **Purchase Order generation**.
- **AI Demand Forecasting (Python FastAPI + Scikit-learn)** — Evaluates **Seasonal Ridge Regression (Fourier features)**, **Random Forest Regressor (lags + rolling stats)**, and **Seasonal EWMA Baseline** on historical sales via chronological holdout validation (MAE, RMSE, MAPE, R²), detects day-of-week seasonality, projects stockout dates, and plots actual vs. predicted demand with 90% confidence intervals. Includes a clean JS statistical fallback if the Python service is offline.
- **Supplier & Purchase Order Management** — Supplier directory with lead time, on-time delivery %, price index, and PO spend comparison chart; full PO lifecycle (`pending` → `ordered` → `received` / `cancelled`) where receiving automatically creates new tracked batches and stock movements.
- **Stock Movement Ledger** — Purchases, FEFO sales, returns, damages, and expired write-offs with product-wise summary reports.
- **Reports & Exports** — Inventory Valuation, Expiry & Batch Risk, Low-Stock & Reorder, and Supplier Performance reports exportable in both **PDF** and **CSV**.
- **Security & RBAC** — JWT authentication, `bcryptjs` password hashing, and 4 enforced roles: **Admin**, **Inventory Manager**, **Staff**, **Viewer**.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Recharts, Lucide React, jsPDF, QRCode |
| Backend API | Node.js, Express.js, Zod validation, JWT, bcryptjs |
| Database | MongoDB + Mongoose *(with automatic zero-config persisted JSON fallback at `backend/data/db.json` when MongoDB is unreachable)* |
| AI / ML Service | Python 3, FastAPI, Uvicorn, Pandas, NumPy, Scikit-learn |

---

## Quick Start (Local Development)

### 1. Start the AI Forecasting Service (Python)
```powershell
cd ai-service
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8050 --reload
```
Health check: `http://127.0.0.1:8050/health`

### 2. Start the Backend API (Node.js)
```powershell
cd backend
cp .env.example .env   # Windows: Copy-Item .env.example .env
npm install
npm start
```
- API runs at `http://localhost:5050/api`
- If `MONGO_URI` is reachable, Mongoose connects natively to **MongoDB**.
- If MongoDB is not running locally, the server automatically activates the persisted JSON store at `backend/data/db.json` mirroring all Mongoose schemas — and seeds realistic sample data tagged `isSample: true`.
- To run the standalone seed reset: `npm run seed -- --reset`
- To run the math engine unit tests: `npm run test:engine`

### 3. Start the Frontend Dashboard (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5180`.

---

## Demo Accounts (Sample RBAC Credentials)

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Admin** | `admin@stocksense.ai` | `Admin@123` | Full access including Users, Settings & Sample Data cleanup |
| **Inventory Manager** | `manager@stocksense.ai` | `Manager@123` | Products, Batches, Replenishment, Suppliers, POs, Reports |
| **Staff** | `staff@stocksense.ai` | `Staff@123` | View inventory, receive batches/POs, record movements & FEFO issues |
| **Viewer** | `viewer@stocksense.ai` | `Viewer@123` | Read-only dashboards, forecasts & reports |

*(Clear or re-seed sample records anytime inside **Settings & Roles** as Admin. All sample records are tagged `isSample: true`.)*

---

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, data flow, MongoDB schema & mathematical engine formulas
- [API_DOCS.md](./API_DOCS.md) — Complete REST API reference & RBAC matrix
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Docker Compose, GitHub setup, MongoDB Atlas, Render/Railway/Vercel deployment & presentation checklist
