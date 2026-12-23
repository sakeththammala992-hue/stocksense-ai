const express = require('express');
const { z } = require('zod');
const { Batch, Product, StockMovement } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { syncProductMetrics } = require('../services/inventoryEngine');
const { getExpiryStatus, round } = require('../utils/calculations');

const router = express.Router();
router.use(authenticate);

const batchSchema = z.object({
  product: z.string().min(1),
  supplier: z.string().nullable().optional(),
  batchNumber: z.string().min(2).max(60),
  quantity: z.coerce.number().min(0),
  manufacturingDate: z.string().min(4),
  expiryDate: z.string().min(4),
  purchasePrice: z.coerce.number().min(0),
  warehouseLocation: z.string().max(60).optional(),
  status: z.enum(['active', 'quarantined', 'expired', 'depleted']).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.product) filter.product = req.query.product;
    const batches = await Batch.find(filter)
      .populate('product', 'name sku unit category unitCost sellingPrice')
      .populate('supplier', 'name code')
      .sort({ expiryDate: 1 })
      .lean();
    const now = new Date();
    res.json({
      batches: batches.map((b) => ({ ...b, expiryInfo: getExpiryStatus(b.expiryDate, now) })),
    });
  })
);

router.post(
  '/',
  authorize('admin', 'inventory_manager', 'staff'),
  asyncHandler(async (req, res) => {
    const data = batchSchema.parse(req.body);
    const product = await Product.findById(data.product);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const exp = getExpiryStatus(data.expiryDate);
    const status = data.quantity === 0 ? 'depleted' : exp.daysToExpiry <= 0 ? 'expired' : 'active';

    const batch = await Batch.create({
      product: product._id,
      supplier: data.supplier || product.supplier || null,
      batchNumber: data.batchNumber.trim().toUpperCase(),
      quantity: data.quantity,
      initialQuantity: data.quantity,
      manufacturingDate: new Date(data.manufacturingDate),
      expiryDate: new Date(data.expiryDate),
      purchasePrice: data.purchasePrice,
      warehouseLocation: data.warehouseLocation || 'Main Warehouse',
      status,
      isSample: false,
    });

    if (data.quantity > 0) {
      await StockMovement.create({
        product: product._id,
        batch: batch._id,
        batchNumber: batch.batchNumber,
        type: 'purchase',
        quantity: data.quantity,
        absQuantity: data.quantity,
        unitPrice: data.purchasePrice,
        totalValue: round(data.quantity * data.purchasePrice, 2),
        reference: `BATCH-${batch.batchNumber}`,
        notes: `New batch received (exp: ${data.expiryDate.slice(0, 10)})`,
        performedBy: req.user.name,
        movementDate: new Date(),
        isSample: false,
      });
    }

    await syncProductMetrics(product._id, { refreshDemandFromSales: false });
    res.status(201).json({ batch });
  })
);

router.put(
  '/:id',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const updates = z
      .object({
        quantity: z.coerce.number().min(0).optional(),
        expiryDate: z.string().optional(),
        warehouseLocation: z.string().optional(),
        clearanceDiscountPct: z.coerce.number().min(0).max(90).optional(),
        status: z.enum(['active', 'quarantined', 'expired', 'depleted']).optional(),
      })
      .parse(req.body);

    if (updates.expiryDate) updates.expiryDate = new Date(updates.expiryDate);
    const batch = await Batch.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true });
    if (!batch) return res.status(404).json({ error: 'Batch not found.' });

    await syncProductMetrics(batch.product, { refreshDemandFromSales: false });
    res.json({ batch });
  })
);

router.post(
  '/:id/writeoff',
  authorize('admin', 'inventory_manager', 'staff'),
  asyncHandler(async (req, res) => {
    const batch = await Batch.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch not found.' });
    if (batch.quantity <= 0) return res.status(400).json({ error: 'Batch is already depleted.' });

    const writtenOffQty = batch.quantity;
    batch.quantity = 0;
    batch.status = 'depleted';
    await batch.save();

    await StockMovement.create({
      product: batch.product,
      batch: batch._id,
      batchNumber: batch.batchNumber,
      type: 'expired_writeoff',
      quantity: -writtenOffQty,
      absQuantity: writtenOffQty,
      unitPrice: batch.purchasePrice,
      totalValue: round(writtenOffQty * batch.purchasePrice, 2),
      reference: `WO-${batch.batchNumber}`,
      notes: req.body?.reason || 'Expired/damaged batch quarantined and written off',
      performedBy: req.user.name,
      movementDate: new Date(),
      isSample: false,
    });

    await syncProductMetrics(batch.product, { refreshDemandFromSales: false });
    res.json({ message: `Wrote off ${writtenOffQty} units from batch ${batch.batchNumber}.`, writtenOffQty });
  })
);

router.delete(
  '/:id',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const batch = await Batch.findByIdAndDelete(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch not found.' });
    await syncProductMetrics(batch.product, { refreshDemandFromSales: false });
    res.json({ message: 'Batch deleted.' });
  })
);

module.exports = router;
