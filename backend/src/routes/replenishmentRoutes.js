const express = require('express');
const { z } = require('zod');
const { Product, Batch, Supplier, PurchaseOrder } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const {
  calculateExpiryRisk,
  calculateReplenishmentRecommendation,
  round,
} = require('../utils/calculations');
const { getIncomingPoMap, syncAllProducts } = require('../services/inventoryEngine');

const router = express.Router();
router.use(authenticate);

router.get(
  '/recommendations',
  asyncHandler(async (req, res) => {
    const [products, batches, incomingMap] = await Promise.all([
      Product.find({ active: true }).populate('supplier', 'name code leadTimeDays leadTimeStdDev onTimeRate').lean(),
      Batch.find({ quantity: { $gt: 0 } }).lean(),
      getIncomingPoMap(),
    ]);

    const batchesByProd = new Map();
    batches.forEach((b) => {
      const pid = String(b.product);
      if (!batchesByProd.has(pid)) batchesByProd.set(pid, []);
      batchesByProd.get(pid).push(b);
    });

    const recommendations = products.map((p) => {
      const pBatches = batchesByProd.get(String(p._id)) || [];
      const leadTimeDays = p.leadTimeDays || p.supplier?.leadTimeDays || 7;
      const leadTimeStdDev = p.leadTimeStdDev ?? p.supplier?.leadTimeStdDev ?? 1.2;
      const risk = calculateExpiryRisk(pBatches, p.avgDailyDemand, p.unitCost, p.sellingPrice);
      const futureAtRisk = risk.batchRisks
        .filter((r) => r.daysToExpiry > 0 && r.daysToExpiry <= Math.max(30, leadTimeDays * 2))
        .reduce((s, r) => s + r.unitsAtRisk, 0);
      const incomingPoQty = incomingMap.get(String(p._id)) || 0;

      const calc = calculateReplenishmentRecommendation({
        usableStock: p.usableStock || 0,
        incomingPoQty,
        unitsAtRiskExpiring: futureAtRisk,
        avgDailyDemand: p.avgDailyDemand || 0,
        demandStdDev: p.demandStdDev || 0,
        leadTimeDays,
        leadTimeStdDev,
        serviceLevelZ: p.serviceLevelZ || 1.65,
        orderingCost: p.orderingCost || 50,
        unitCost: p.unitCost || 10,
        holdingCostRate: p.holdingCostRate || 0.25,
        shelfLifeDays: p.shelfLifeDays || 180,
      });

      return {
        productId: String(p._id),
        name: p.name,
        sku: p.sku,
        category: p.category,
        unit: p.unit,
        unitCost: p.unitCost,
        expiredStock: p.expiredStock || 0,
        supplier: p.supplier,
        ...calc,
      };
    });

    const priorityOrder = { critical: 0, high: 1, medium: 2, healthy: 3 };
    recommendations.sort((a, b) => {
      if (priorityOrder[a.urgency] !== priorityOrder[b.urgency]) {
        return priorityOrder[a.urgency] - priorityOrder[b.urgency];
      }
      return b.recommendedOrderQty - a.recommendedOrderQty;
    });

    const needsReorder = recommendations.filter((r) => r.needsReorder);
    res.json({
      summary: {
        totalAnalyzed: recommendations.length,
        reorderRequiredCount: needsReorder.length,
        criticalCount: recommendations.filter((r) => r.urgency === 'critical').length,
        totalRecommendedUnits: needsReorder.reduce((s, r) => s + r.recommendedOrderQty, 0),
        totalEstimatedSpend: round(needsReorder.reduce((s, r) => s + r.estimatedOrderCost, 0), 2),
        shelfLifeCappedCount: needsReorder.filter((r) => r.shelfLifeCapApplied).length,
      },
      recommendations,
    });
  })
);

router.post(
  '/recalculate',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const synced = await syncAllProducts({ refreshDemandFromSales: true });
    res.json({
      message: `Recalculated Safety Stock, ROP, EOQ, and expiry alerts for ${synced.length} products.`,
      count: synced.length,
    });
  })
);

router.post(
  '/generate-po',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        productId: z.string().min(1),
        quantity: z.coerce.number().positive(),
        notes: z.string().max(300).optional(),
      })
      .parse(req.body);

    const product = await Product.findById(body.productId).lean();
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    let supplierId = product.supplier;
    if (!supplierId) {
      const firstSup = await Supplier.findOne({ active: true }).lean();
      if (!firstSup) return res.status(400).json({ error: 'No supplier available. Please create a supplier first.' });
      supplierId = firstSup._id;
    }

    const supplier = await Supplier.findById(supplierId).lean();
    const leadTime = product.leadTimeDays || supplier?.leadTimeDays || 7;
    const totalCost = round(body.quantity * product.unitCost, 2);
    const poNumber = `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

    const po = await PurchaseOrder.create({
      poNumber,
      supplier: supplierId,
      items: [
        {
          product: product._id,
          productName: product.name,
          sku: product.sku,
          quantity: Math.ceil(body.quantity),
          unitCost: product.unitCost,
          totalCost,
          receivedQuantity: 0,
        },
      ],
      totalAmount: totalCost,
      status: 'pending',
      expectedDeliveryDate: new Date(Date.now() + leadTime * 86400000),
      notes: body.notes || `Auto-generated from Replenishment Engine (EOQ/ROP recommendation for ${product.sku}).`,
      autoGenerated: true,
      createdBy: req.user.name,
      isSample: false,
    });

    const populated = await PurchaseOrder.findById(po._id)
      .populate('supplier', 'name code email')
      .lean();
    res.status(201).json({ purchaseOrder: populated });
  })
);

module.exports = router;
