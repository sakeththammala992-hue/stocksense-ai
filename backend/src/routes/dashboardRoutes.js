const express = require('express');
const { Product, Batch, StockMovement, PurchaseOrder, Alert, Supplier } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { getExpiryStatus, round } = require('../utils/calculations');
const { checkAiHealth } = require('../services/aiClient');
const { getMode } = require('../config/db');

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [products, batches, movements, orders, alerts, suppliers, aiHealth] = await Promise.all([
      Product.find({ active: true }).populate('supplier', 'name code leadTimeDays').lean(),
      Batch.find({ quantity: { $gt: 0 } }).lean(),
      StockMovement.find({ movementDate: { $gte: new Date(Date.now() - 30 * 86400000) } })
        .sort({ movementDate: 1 })
        .lean(),
      PurchaseOrder.find({}).lean(),
      Alert.find({ acknowledged: false }).sort({ createdAt: -1 }).lean(),
      Supplier.find({ active: true }).lean(),
      checkAiHealth(),
    ]);

    const now = new Date();
    let totalInventoryValue = 0;
    let totalRetailValue = 0;
    let totalAvailableUnits = 0;
    let totalExpiredUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const categoryMap = new Map();
    const lowStockProducts = [];

    products.forEach((p) => {
      const usable = Number(p.usableStock || 0);
      const expired = Number(p.expiredStock || 0);
      const rop = Number(p.reorderPoint || 0);
      const val = usable * Number(p.unitCost || 0);
      const retail = usable * Number(p.sellingPrice || 0);

      totalInventoryValue += val;
      totalRetailValue += retail;
      totalAvailableUnits += usable;
      totalExpiredUnits += expired;

      const catEntry = categoryMap.get(p.category) || {
        category: p.category,
        value: 0,
        units: 0,
        products: 0,
      };
      catEntry.value = round(catEntry.value + val, 2);
      catEntry.units += usable;
      catEntry.products += 1;
      categoryMap.set(p.category, catEntry);

      if (usable <= 0) {
        outOfStockCount += 1;
        lowStockProducts.push({ ...p, stockStatus: 'out_of_stock' });
      } else if (usable <= rop) {
        lowStockCount += 1;
        lowStockProducts.push({ ...p, stockStatus: 'low_stock' });
      }
    });

    // Expiry bucket breakdown across active batches
    const expiryBuckets = { expired: 0, within7: 0, within15: 0, within30: 0, healthy: 0 };
    const expiryValue = { expired: 0, within7: 0, within15: 0, within30: 0, healthy: 0 };
    let expiringSoonProducts = new Set();

    batches.forEach((b) => {
      const exp = getExpiryStatus(b.expiryDate, now);
      const qty = Number(b.quantity || 0);
      const val = qty * Number(b.purchasePrice || 0);
      if (exp.status === 'expired') {
        expiryBuckets.expired += qty;
        expiryValue.expired += val;
      } else if (exp.status === 'expiring_7') {
        expiryBuckets.within7 += qty;
        expiryValue.within7 += val;
        expiringSoonProducts.add(String(b.product));
      } else if (exp.status === 'expiring_15') {
        expiryBuckets.within15 += qty;
        expiryValue.within15 += val;
        expiringSoonProducts.add(String(b.product));
      } else if (exp.status === 'expiring_30') {
        expiryBuckets.within30 += qty;
        expiryValue.within30 += val;
        expiringSoonProducts.add(String(b.product));
      } else {
        expiryBuckets.healthy += qty;
        expiryValue.healthy += val;
      }
    });

    // 30-day stock movement trend
    const trendMap = new Map();
    for (let i = 29; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
      trendMap.set(d, { date: d, label: d.slice(5), inbound: 0, outbound: 0, wastage: 0 });
    }
    movements.forEach((m) => {
      const key = new Date(m.movementDate).toISOString().slice(0, 10);
      if (!trendMap.has(key)) return;
      const bucket = trendMap.get(key);
      const absQty = Math.abs(Number(m.quantity || 0));
      if (m.type === 'purchase' || m.type === 'return') bucket.inbound += absQty;
      else if (m.type === 'sale') bucket.outbound += absQty;
      else if (m.type === 'damage' || m.type === 'expired_writeoff') bucket.wastage += absQty;
    });

    const sampleCount = products.filter((p) => p.isSample).length;
    const realCount = products.length - sampleCount;
    const dataMode =
      products.length === 0 ? 'empty' : sampleCount > 0 && realCount > 0 ? 'mixed' : sampleCount > 0 ? 'sample' : 'live';

    const openPOs = orders.filter((o) => ['pending', 'ordered'].includes(o.status));

    res.json({
      systemStatus: {
        dbMode: getMode(),
        aiServiceOnline: aiHealth.online,
        aiServiceLabel: aiHealth.online ? 'Python Scikit-learn Active' : 'JS Statistical Fallback',
        dataMode,
        sampleProducts: sampleCount,
        liveProducts: realCount,
      },
      kpis: {
        totalProducts: products.length,
        totalSuppliers: suppliers.length,
        totalAvailableUnits,
        totalExpiredUnits,
        totalInventoryValue: round(totalInventoryValue, 2),
        totalRetailValue: round(totalRetailValue, 2),
        lowStockCount,
        outOfStockCount,
        approachingExpiryCount: expiringSoonProducts.size,
        expiringWithin7Units: expiryBuckets.within7,
        expiringWithin15Units: expiryBuckets.within15,
        expiringWithin30Units: expiryBuckets.within30,
        expiredBatchCount: batches.filter((b) => getExpiryStatus(b.expiryDate, now).status === 'expired').length,
        valueAtExpiryRisk: round(expiryValue.expired + expiryValue.within7 + expiryValue.within15, 2),
        openPurchaseOrders: openPOs.length,
        openPoValue: round(openPOs.reduce((s, o) => s + Number(o.totalAmount || 0), 0), 2),
        activeAlerts: alerts.length,
        criticalAlerts: alerts.filter((a) => a.severity === 'critical').length,
      },
      movementTrend: Array.from(trendMap.values()),
      categoryValuation: Array.from(categoryMap.values()).sort((a, b) => b.value - a.value),
      expiryBreakdown: [
        { name: 'Expired', units: expiryBuckets.expired, value: round(expiryValue.expired, 2), color: '#dc2626' },
        { name: '≤ 7 Days', units: expiryBuckets.within7, value: round(expiryValue.within7, 2), color: '#ea580c' },
        { name: '8–15 Days', units: expiryBuckets.within15, value: round(expiryValue.within15, 2), color: '#d97706' },
        { name: '16–30 Days', units: expiryBuckets.within30, value: round(expiryValue.within30, 2), color: '#eab308' },
        { name: '> 30 Days', units: expiryBuckets.healthy, value: round(expiryValue.healthy, 2), color: '#10b981' },
      ],
      lowStockProducts: lowStockProducts
        .sort((a, b) => a.usableStock - b.usableStock)
        .slice(0, 8),
      recentAlerts: alerts.slice(0, 8),
    });
  })
);

module.exports = router;
