# REST API Documentation — StockSense AI

Base URL: `http://localhost:5000/api`  
Authentication: `Authorization: Bearer <JWT_TOKEN>` (required on all routes except `/health`, `/auth/login`, `/auth/register`)

## Role Matrix

- **A** = `admin`, **M** = `inventory_manager`, **S** = `staff`, **V** = `viewer`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/health` | Public | Backend health & DB mode |
| POST | `/auth/login` | Public | Sign in and obtain JWT |
| POST | `/auth/register` | Public | Register new account (defaults to `viewer`) |
| GET | `/auth/me` | A, M, S, V | Current authenticated user |
| GET / POST / PATCH | `/auth/users`, `/auth/users/:id` | A | User & role management |
| GET | `/dashboard` | A, M, S, V | KPIs, 30d trends, category valuation, expiry buckets, alerts |
| GET | `/products` | A, M, S, V | List products (supports `search`, `category`, `status`, `dataType`) |
| GET | `/products/:id` | A, M, S, V | Single product with batches |
| POST / PUT / DELETE | `/products`, `/products/:id` | A, M | Product CRUD + auto metric sync |
| GET | `/products/export/csv` | A, M, S, V | Export full product catalog CSV |
| POST | `/products/import/csv` | A, M | Bulk upsert products from CSV text |
| GET | `/batches` | A, M, S, V | List batches (filterable by `product`) |
| POST | `/batches` | A, M, S | Add new batch + auto purchase movement |
| PUT / DELETE | `/batches/:id` | A, M | Update/quarantine or delete batch |
| POST | `/batches/:id/writeoff` | A, M, S | Write off expired/damaged batch stock |
| GET | `/expiry/overview` | A, M, S, V | Expiry buckets, risk scores & clearance recommendations |
| POST | `/expiry/fefo/simulate` | A, M, S, V | Dry-run FEFO batch allocation plan |
| POST | `/expiry/fefo/issue` | A, M, S | Execute FEFO deduction (blocks expired batches!) |
| POST | `/expiry/apply-discount/:batchId` | A, M | Apply clearance discount percentage |
| GET | `/replenishment/recommendations` | A, M, S, V | ROP, SS, EOQ & shelf-life-capped order qty + formulas |
| POST | `/replenishment/recalculate` | A, M | Sync demand stats, metrics & alerts for all SKUs |
| POST | `/replenishment/generate-po` | A, M | Generate pending Purchase Order from recommendation |
| GET | `/forecast/status` | A, M, S, V | Check Python FastAPI ML microservice health |
| GET | `/forecast/product/:productId?horizon=30` | A, M, S, V | Run ML demand forecast, model comparison & stockout projection |
| GET / POST / PUT / DELETE | `/suppliers`, `/suppliers/:id` | Read: All · C/U: A, M · D: A | Supplier management & delivery performance |
| GET / POST / PATCH | `/purchase-orders`, `/:id/status` | Read: All · C/U: A, M | Purchase Order lifecycle |
| POST | `/purchase-orders/:id/receive` | A, M, S | Receive PO, auto-create batches & movements |
| GET / POST | `/movements` | Read: All · C: A, M, S | Transaction history & product-wise rollup |
| GET | `/reports/:type` (`?format=csv`) | A, M, S, V | `inventory`, `expiry`, `low-stock`, `suppliers` |
| GET / PATCH / POST | `/alerts`, `/:id/acknowledge`, `/acknowledge-all` | Read: All · Ack: A, M, S | Alert center |
| GET / PUT / POST / DELETE | `/settings`, `/settings/sample-data` | Read: All · Write: A | System parameters & sample data cleanup |

## Python AI Microservice (`http://127.0.0.1:8000`)

- `GET /health` — Service status & active Scikit-learn models
- `POST /forecast` — Runs Seasonal Ridge, Random Forest & Seasonal EWMA; returns winning model, holdout metrics, seasonality profile, daily/weekly/monthly forecast, and stockout projection
- `POST /expiry-risk` — Batch-level velocity-based expiry risk scoring & clearance pricing
