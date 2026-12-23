/**
 * End-to-End API Integration Smoke Test for StockSense AI Backend.
 */
const assert = require('assert');
const http = require('http');
const { connectDB, flushSave } = require('../config/db');
const app = require('../app');

function req(port, method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);

    const r = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch {}
        resolve({ status: res.statusCode, body: json, raw: data });
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

async function run() {
  await connectDB();
  const server = app.listen(0);
  const { port } = server.address();

  try {
    // 1. Health
    const health = await req(port, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    console.log('PASS: GET /api/health ->', health.body.dbMode);

    // 2. Unauthenticated blocked
    const unauth = await req(port, 'GET', '/api/dashboard');
    assert.strictEqual(unauth.status, 401);
    console.log('PASS: Unauthenticated /api/dashboard -> 401');

    // 3. Login Admin & Viewer
    const adminLogin = await req(port, 'POST', '/api/auth/login', {
      email: 'admin@stocksense.ai',
      password: 'Admin@123',
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.body.token;
    console.log('PASS: Admin JWT login');

    const viewerLogin = await req(port, 'POST', '/api/auth/login', {
      email: 'viewer@stocksense.ai',
      password: 'Viewer@123',
    });
    assert.strictEqual(viewerLogin.status, 200);
    const viewerToken = viewerLogin.body.token;
    console.log('PASS: Viewer JWT login');

    // 4. RBAC: Viewer cannot create products
    const viewerCreate = await req(port, 'POST', '/api/products', {
      name: 'Blocked Item', sku: 'BLK-001', category: 'Test', unitCost: 1, sellingPrice: 2,
    }, viewerToken);
    assert.strictEqual(viewerCreate.status, 403);
    console.log('PASS: RBAC denied Viewer POST /api/products -> 403');

    // 5. Dashboard KPIs
    const dash = await req(port, 'GET', '/api/dashboard', null, adminToken);
    assert.strictEqual(dash.status, 200);
    assert.ok(dash.body.kpis.totalProducts >= 14);
    assert.ok(dash.body.movementTrend.length === 30);
    console.log(`PASS: Dashboard KPIs -> ${dash.body.kpis.totalProducts} products, value $${dash.body.kpis.totalInventoryValue}, ${dash.body.kpis.activeAlerts} alerts`);

    // 6. Products & Batches
    const prods = await req(port, 'GET', '/api/products', null, adminToken);
    assert.strictEqual(prods.status, 200);
    const milk = prods.body.products.find((p) => p.sku === 'DRY-MLK-101');
    const saline = prods.body.products.find((p) => p.sku === 'MED-SAL-502');
    assert.ok(milk && saline);
    console.log('PASS: GET /api/products verified MILK & SALINE SKUs');

    // 7. Expiry & FEFO strict expired-batch blocking on expired-only product (MED-SAL-502)
    const expOverview = await req(port, 'GET', '/api/expiry/overview', null, adminToken);
    assert.strictEqual(expOverview.status, 200);
    assert.ok(expOverview.body.summary.expiredCount >= 2);
    const blockedIssue = await req(port, 'POST', '/api/expiry/fefo/issue', {
      productId: saline._id,
      quantity: 5,
    }, adminToken);
    assert.strictEqual(blockedIssue.status, 400);
    assert.ok(blockedIssue.body.blockedExpiredBatches?.length > 0);
    console.log('PASS: FEFO strictly blocked issuing expired-only SKU (MED-SAL-502)');

    // 8. Replenishment recommendations
    const rep = await req(port, 'GET', '/api/replenishment/recommendations', null, adminToken);
    assert.strictEqual(rep.status, 200);
    assert.ok(rep.body.summary.reorderRequiredCount >= 1);
    console.log(`PASS: Replenishment Engine -> ${rep.body.summary.reorderRequiredCount} SKUs need reorder`);

    // 9. Forecast (Python if online, JS fallback verified otherwise)
    const fc = await req(port, 'GET', `/api/forecast/product/${milk._id}?horizon=30`, null, adminToken);
    assert.strictEqual(fc.status, 200);
    assert.ok(fc.body.forecast.daily_forecast.length === 30);
    console.log(`PASS: Forecast engine (${fc.body.forecast.engine}) -> model "${fc.body.forecast.model_used}", avg ${fc.body.forecast.avg_daily_forecast}/day`);

    // 10. Reports (JSON & CSV)
    const invRep = await req(port, 'GET', '/api/reports/inventory', null, adminToken);
    assert.strictEqual(invRep.status, 200);
    assert.ok(invRep.body.rows.length >= 14);
    const csvRep = await req(port, 'GET', '/api/reports/expiry?format=csv', null, adminToken);
    assert.strictEqual(csvRep.status, 200);
    assert.ok(csvRep.raw.includes('Batch #'));
    console.log('PASS: Reports JSON & CSV export verified');

    // 11. Suppliers & Purchase Orders
    const sups = await req(port, 'GET', '/api/suppliers', null, adminToken);
    assert.strictEqual(sups.status, 200);
    assert.ok(sups.body.suppliers.length >= 5);
    const pos = await req(port, 'GET', '/api/purchase-orders', null, adminToken);
    assert.strictEqual(pos.status, 200);
    assert.ok(pos.body.purchaseOrders.length >= 4);
    console.log(`PASS: Suppliers (${sups.body.suppliers.length}) & POs (${pos.body.purchaseOrders.length}) verified`);

    // 12. Alerts & Settings
    const alerts = await req(port, 'GET', '/api/alerts', null, adminToken);
    assert.strictEqual(alerts.status, 200);
    const settings = await req(port, 'GET', '/api/settings', null, adminToken);
    assert.strictEqual(settings.status, 200);
    console.log(`PASS: Alerts (${alerts.body.alerts.length}) & Settings verified`);

    console.log('\nALL 12 END-TO-END API SMOKE TESTS PASSED.');
  } finally {
    flushSave();
    server.close();
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
