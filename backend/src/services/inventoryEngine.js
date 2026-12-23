/**
 * StockSense AI — Core Inventory Engine Service
 * Keeps product stock rollups, demand stats, ROP/SS/EOQ, batch statuses,
 * and automated stock/expiry/reorder alerts continuously synchronized.
 */

const { Product, Batch, StockMovement, PurchaseOrder, Alert, Supplier } = require('../models');
const {
  getExpiryStatus,
  calculateExpiryRisk,
  calculateReplenishmentRecommendation,
  allocateFEFO,
  round,
} = require('../utils/calculations');

async function getProductDemandHistory(productId, days = 90) {
  const cutoff = new Date(Date.now() - days * 86400000);
  const moves = await StockMovement.find({
    product: productId,
    type: 'sale',
    movementDate: { $gte: cutoff },
  })
    .sort({ movementDate: 1 })
    .lean();

  const dailyMap = new Map();
  moves.forEach((m) => {
    const key = new Date(m.movementDate).toISOString().slice(0, 10);
    dailyMap.set(key, (dailyMap.get(key) || 0) + Math.abs(Number(m.quantity) || 0));
  });

  // Fill continuous calendar range if we have at least 1 sale
  if (dailyMap.size === 0) return [];
  const dates = Array.from(dailyMap.keys()).sort();
  const start = new Date(`${dates[0]}T00:00:00Z`);
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);

  const series = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    series.push({ date: iso, quantity: round(dailyMap.get(iso) || 0, 2) });
  }
  return series;
}

function computeDemandStatsFromSeries(series, fallbackAvg = 5, fallbackStd = 1.5) {
  if (!series || series.length < 7) {
    return { avgDailyDemand: fallbackAvg, demandStdDev: fallbackStd };
  }
  const vals = series.slice(-60).map((s) => Number(s.quantity) || 0);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  if (avg <= 0) return { avgDailyDemand: fallbackAvg, demandStdDev: fallbackStd };
  const variance = vals.reduce((s, v) => s + (v - avg) ** 2, 0) / vals.length;
  return {
    avgDailyDemand: round(avg, 2),
    demandStdDev: round(Math.max(0.25, Math.sqrt(variance)), 2),
  };
}

async function getIncomingPoMap() {
  const openPOs = await PurchaseOrder.find({
    status: { $in: ['pending', 'ordered'] },
  }).lean();

  const map = new Map();
  openPOs.forEach((po) => {
    (po.items || []).forEach((item) => {
      const pid = String(item.product);
      const pendingQty = Math.max(0, Number(item.quantity || 0) - Number(item.receivedQuantity || 0));
      map.set(pid, (map.get(pid) || 0) + pendingQty);
    });
  });
  return map;
}

async function upsertAlert({ dedupeKey, type, severity, title, message, productId, batchId = null, isSample = false }) {
  const existing = await Alert.findOne({ dedupeKey, acknowledged: false });
  if (existing) {
    existing.severity = severity;
    existing.title = title;
    existing.message = message;
    await existing.save();
    return existing;
  }
  return Alert.create({
    dedupeKey,
    type,
    severity,
    title,
    message,
    product: productId || null,
    batch: batchId || null,
    acknowledged: false,
    isSample,
  });
}

async function syncProductMetrics(productId, { refreshDemandFromSales = true } = {}) {
  const product = await Product.findById(productId);
  if (!product) return null;

  const batches = await Batch.find({ product: product._id });
  const now = new Date();
  let totalStock = 0;
  let usableStock = 0;
  let expiredStock = 0;

  for (const b of batches) {
    const qty = Math.max(0, Number(b.quantity) || 0);
    const exp = getExpiryStatus(b.expiryDate, now);
    let desiredStatus = b.status;
    if (qty === 0) desiredStatus = 'depleted';
    else if (b.status === 'quarantined') desiredStatus = 'quarantined';
    else if (exp.daysToExpiry <= 0) desiredStatus = 'expired';
    else desiredStatus = 'active';

    if (desiredStatus !== b.status) {
      b.status = desiredStatus;
      await b.save();
    }

    totalStock += qty;
    if (desiredStatus === 'expired') expiredStock += qty;
    else if (desiredStatus === 'active') usableStock += qty;
  }

  let avgDailyDemand = product.avgDailyDemand || 0;
  let demandStdDev = product.demandStdDev || 0;

  if (refreshDemandFromSales) {
    const series = await getProductDemandHistory(product._id, 90);
    const stats = computeDemandStatsFromSeries(series, avgDailyDemand, demandStdDev);
    avgDailyDemand = stats.avgDailyDemand;
    demandStdDev = stats.demandStdDev;
  }

  const supplier = product.supplier ? await Supplier.findById(product.supplier).lean() : null;
  const leadTimeDays = product.leadTimeDays || supplier?.leadTimeDays || 7;
  const leadTimeStdDev = product.leadTimeStdDev ?? supplier?.leadTimeStdDev ?? 1.2;

  const risk = calculateExpiryRisk(batches, avgDailyDemand, product.unitCost, product.sellingPrice, now);
  const incomingPoMap = await getIncomingPoMap();
  const incomingPoQty = incomingPoMap.get(String(product._id)) || 0;

  // Exclude already-expired batches from additional future waste (since usableStock already excluded them)
  const futureExpiringRisk = risk.batchRisks
    .filter((r) => r.daysToExpiry > 0 && r.daysToExpiry <= Math.max(30, leadTimeDays * 2))
    .reduce((s, r) => s + r.unitsAtRisk, 0);

  const rec = calculateReplenishmentRecommendation({
    usableStock,
    incomingPoQty,
    unitsAtRiskExpiring: futureExpiringRisk,
    avgDailyDemand,
    demandStdDev,
    leadTimeDays,
    leadTimeStdDev,
    serviceLevelZ: product.serviceLevelZ || 1.65,
    orderingCost: product.orderingCost || 50,
    unitCost: product.unitCost || 10,
    holdingCostRate: product.holdingCostRate || 0.25,
    shelfLifeDays: product.shelfLifeDays || 180,
  });

  product.totalStock = totalStock;
  product.usableStock = usableStock;
  product.expiredStock = expiredStock;
  product.avgDailyDemand = avgDailyDemand;
  product.demandStdDev = demandStdDev;
  product.safetyStock = rec.safetyStock.value;
  product.reorderPoint = product.manualReorderPoint != null ? product.manualReorderPoint : rec.reorderPoint.value;
  product.eoq = rec.eoq.value;
  await product.save();

  // Sync Alerts for this product
  if (usableStock <= 0) {
    await upsertAlert({
      dedupeKey: `oos:${product._id}`,
      type: 'out_of_stock',
      severity: 'critical',
      title: `Out of Stock: ${product.name}`,
      message: `${product.name} (${product.sku}) has 0 usable units available.${expiredStock > 0 ? ` (${expiredStock} expired units blocked.)` : ''}`,
      productId: product._id,
      isSample: product.isSample,
    });
  } else if (rec.needsReorder) {
    await upsertAlert({
      dedupeKey: `low:${product._id}`,
      type: 'low_stock',
      severity: rec.urgency === 'critical' ? 'critical' : 'warning',
      title: `Reorder Needed: ${product.name}`,
      message: `Usable stock (${usableStock}) / effective position (${rec.inventoryPosition}) is at or below ROP (${product.reorderPoint}). Recommended PO: ${rec.recommendedOrderQty} ${product.unit}.`,
      productId: product._id,
      isSample: product.isSample,
    });
  }

  for (const br of risk.batchRisks) {
    if (br.daysToExpiry <= 0) {
      await upsertAlert({
        dedupeKey: `exp:${br.batchId}`,
        type: 'expired',
        severity: 'critical',
        title: `Expired Batch Blocked: ${br.batchNumber}`,
        message: `${product.name} batch ${br.batchNumber} (${br.quantity} ${product.unit}) expired ${Math.abs(br.daysToExpiry)}d ago. Issuance is blocked — quarantine or write off.`,
        productId: product._id,
        batchId: br.batchId,
        isSample: product.isSample,
      });
    } else if (br.daysToExpiry <= 15) {
      await upsertAlert({
        dedupeKey: `soon:${br.batchId}`,
        type: 'expiring_soon',
        severity: br.daysToExpiry <= 7 ? 'critical' : 'warning',
        title: `Expiring in ${br.daysToExpiry}d: ${product.name}`,
        message: `Batch ${br.batchNumber} (${br.quantity} ${product.unit}) expires in ${br.daysToExpiry} days. Risk score ${br.riskScore}/100. Action: ${br.recommendedAction}.`,
        productId: product._id,
        batchId: br.batchId,
        isSample: product.isSample,
      });
    }
  }

  return { product, recommendation: rec, expiryRisk: risk };
}

async function syncAllProducts({ refreshDemandFromSales = true } = {}) {
  const products = await Product.find({ active: true });
  const results = [];
  for (const p of products) {
    const r = await syncProductMetrics(p._id, { refreshDemandFromSales });
    if (r) results.push(r);
  }
  return results;
}

/**
 * Execute an actual FEFO stock issue across eligible non-expired batches.
 * Throws 400 error if only expired stock exists or insufficient usable stock.
 */
async function executeFefoIssue({
  productId,
  quantity,
  type = 'sale',
  reference = '',
  notes = '',
  performedBy = 'System',
  unitPriceOverride = null,
  isSample = false,
}) {
  const product = await Product.findById(productId);
  if (!product) {
    const err = new Error('Product not found');
    err.statusCode = 404;
    throw err;
  }

  const batches = await Batch.find({ product: product._id });
  const plan = allocateFEFO(batches, quantity);

  if (plan.allocations.length === 0) {
    const msg =
      plan.blockedExpiredBatches.length > 0
        ? `Cannot issue ${product.name}: remaining stock exists only in expired batches (${plan.blockedExpiredBatches.map((b) => b.batchNumber).join(', ')}) which are blocked by FEFO safety controls.`
        : `Cannot issue ${product.name}: no usable stock available.`;
    const err = new Error(msg);
    err.statusCode = 400;
    err.blockedExpiredBatches = plan.blockedExpiredBatches;
    throw err;
  }

  if (!plan.canFulfill) {
    const err = new Error(
      `Insufficient usable stock for ${product.name}. Requested ${quantity}, available non-expired stock is ${plan.totalEligibleStock}.`
    );
    err.statusCode = 400;
    err.plan = plan;
    throw err;
  }

  const unitPrice = unitPriceOverride != null ? Number(unitPriceOverride) : product.sellingPrice;
  const createdMovements = [];

  for (const alloc of plan.allocations) {
    const batchDoc = await Batch.findById(alloc.batchId);
    batchDoc.quantity = Math.max(0, batchDoc.quantity - alloc.allocatedQty);
    if (batchDoc.quantity === 0) batchDoc.status = 'depleted';
    await batchDoc.save();

    const mv = await StockMovement.create({
      product: product._id,
      batch: batchDoc._id,
      batchNumber: batchDoc.batchNumber,
      type,
      quantity: -alloc.allocatedQty,
      absQuantity: alloc.allocatedQty,
      unitPrice,
      totalValue: round(alloc.allocatedQty * unitPrice, 2),
      reference: reference || `FEFO-${Date.now().toString().slice(-6)}`,
      notes: notes || `Issued via FEFO (expires in ${alloc.daysToExpiry}d)`,
      performedBy,
      movementDate: new Date(),
      isSample,
    });
    createdMovements.push(mv);
  }

  await syncProductMetrics(product._id, { refreshDemandFromSales: type === 'sale' });

  return {
    product: product.name,
    sku: product.sku,
    plan,
    movements: createdMovements,
  };
}

module.exports = {
  getProductDemandHistory,
  computeDemandStatsFromSeries,
  getIncomingPoMap,
  syncProductMetrics,
  syncAllProducts,
  executeFefoIssue,
};
