const express = require('express');
const { z } = require('zod');
const { Product, Batch } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { calculateExpiryRisk, allocateFEFO, round } = require('../utils/calculations');
const { executeFefoIssue, syncProductMetrics } = require('../services/inventoryEngine');

const router = express.Router();
router.use(authenticate);

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const [products, batches] = await Promise.all([
      Product.find({ active: true }).populate('supplier', 'name').lean(),
      Batch.find({ quantity: { $gt: 0 } }).sort({ expiryDate: 1 }).lean(),
    ]);

    const productMap = new Map(products.map((p) => [String(p._id), p]));
    const batchesByProd = new Map();
    batches.forEach((b) => {
      const pid = String(b.product);
      if (!batchesByProd.has(pid)) batchesByProd.set(pid, []);
      batchesByProd.get(pid).push(b);
    });

    const allBatchRisks = [];
    const buckets = {
      expired: [],
      within7: [],
      within15: [],
      within30: [],
      healthy: [],
    };
    let totalValueAtRisk = 0;
    let totalUnitsAtRisk = 0;

    products.forEach((p) => {
      const pBatches = batchesByProd.get(String(p._id)) || [];
      if (pBatches.length === 0) return;
      const risk = calculateExpiryRisk(pBatches, p.avgDailyDemand, p.unitCost, p.sellingPrice);
      totalValueAtRisk += risk.summary.totalValueAtRisk;
      totalUnitsAtRisk += risk.summary.totalUnitsAtRisk;

      risk.batchRisks.forEach((br) => {
        const rawBatch = pBatches.find((b) => String(b._id) === br.batchId);
        const enriched = {
          ...br,
          productId: String(p._id),
          productName: p.name,
          sku: p.sku,
          category: p.category,
          unit: p.unit,
          unitCost: p.unitCost,
          sellingPrice: p.sellingPrice,
          avgDailyDemand: p.avgDailyDemand,
          supplierName: p.supplier?.name || 'Unassigned',
          warehouseLocation: rawBatch?.warehouseLocation || 'Main Warehouse',
          batchStatus: rawBatch?.status || 'active',
          appliedDiscountPct: rawBatch?.clearanceDiscountPct || 0,
        };
        allBatchRisks.push(enriched);

        if (br.daysToExpiry <= 0) buckets.expired.push(enriched);
        else if (br.daysToExpiry <= 7) buckets.within7.push(enriched);
        else if (br.daysToExpiry <= 15) buckets.within15.push(enriched);
        else if (br.daysToExpiry <= 30) buckets.within30.push(enriched);
        else buckets.healthy.push(enriched);
      });
    });

    // Sort FEFO priority
    allBatchRisks.sort((a, b) => a.daysToExpiry - b.daysToExpiry);

    res.json({
      summary: {
        expiredCount: buckets.expired.length,
        expiredUnits: buckets.expired.reduce((s, b) => s + b.quantity, 0),
        within7Count: buckets.within7.length,
        within7Units: buckets.within7.reduce((s, b) => s + b.quantity, 0),
        within15Count: buckets.within15.length,
        within15Units: buckets.within15.reduce((s, b) => s + b.quantity, 0),
        within30Count: buckets.within30.length,
        within30Units: buckets.within30.reduce((s, b) => s + b.quantity, 0),
        healthyCount: buckets.healthy.length,
        totalUnitsAtRisk: round(totalUnitsAtRisk, 1),
        totalValueAtRisk: round(totalValueAtRisk, 2),
      },
      buckets,
      allBatches: allBatchRisks,
      clearanceRecommendations: allBatchRisks
        .filter((b) => b.daysToExpiry > 0 && b.recommendedDiscountPct > 0)
        .sort((a, b) => b.riskScore - a.riskScore),
    });
  })
);

router.post(
  '/fefo/simulate',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        productId: z.string().min(1),
        quantity: z.coerce.number().positive(),
      })
      .parse(req.body);
    const product = await Product.findById(body.productId).lean();
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const batches = await Batch.find({ product: product._id }).lean();
    const plan = allocateFEFO(batches, body.quantity);
    res.json({ product: { _id: product._id, name: product.name, sku: product.sku, unit: product.unit }, plan });
  })
);

router.post(
  '/fefo/issue',
  authorize('admin', 'inventory_manager', 'staff'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        productId: z.string().min(1),
        quantity: z.coerce.number().positive(),
        type: z.enum(['sale', 'damage', 'adjustment']).optional(),
        reference: z.string().max(60).optional(),
        notes: z.string().max(240).optional(),
      })
      .parse(req.body);

    const result = await executeFefoIssue({
      productId: body.productId,
      quantity: body.quantity,
      type: body.type || 'sale',
      reference: body.reference,
      notes: body.notes,
      performedBy: req.user.name,
      isSample: false,
    });
    res.json(result);
  })
);

router.post(
  '/apply-discount/:batchId',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const { discountPct } = z.object({ discountPct: z.coerce.number().min(0).max(90) }).parse(req.body);
    const batch = await Batch.findByIdAndUpdate(
      req.params.batchId,
      { $set: { clearanceDiscountPct: discountPct } },
      { new: true }
    );
    if (!batch) return res.status(404).json({ error: 'Batch not found.' });
    await syncProductMetrics(batch.product, { refreshDemandFromSales: false });
    res.json({ message: `Applied ${discountPct}% clearance discount to ${batch.batchNumber}.`, batch });
  })
);

module.exports = router;
