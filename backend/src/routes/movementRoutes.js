const express = require('express');
const { z } = require('zod');
const { StockMovement, Product, Batch } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { executeFefoIssue, syncProductMetrics } = require('../services/inventoryEngine');
const { round } = require('../utils/calculations');

const router = express.Router();
router.use(authenticate);

const movementSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(['purchase', 'sale', 'damage', 'return', 'expired_writeoff', 'adjustment']),
  quantity: z.coerce.number().positive(),
  batchNumber: z.string().optional(),
  expiryDate: z.string().optional(),
  manufacturingDate: z.string().optional(),
  unitPrice: z.coerce.number().min(0).optional(),
  reference: z.string().max(60).optional(),
  notes: z.string().max(300).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { type, productId, limit = 150 } = req.query;
    const filter = {};
    if (type && type !== 'all') filter.type = type;
    if (productId && productId !== 'all') filter.product = productId;

    const movements = await StockMovement.find(filter)
      .populate('product', 'name sku unit category')
      .sort({ movementDate: -1 })
      .limit(Math.min(500, Number(limit) || 150))
      .lean();

    // Product-wise summary rollup
    const summaryMap = new Map();
    movements.forEach((m) => {
      const pid = String(m.product?._id || m.product);
      const entry = summaryMap.get(pid) || {
        productId: pid,
        productName: m.product?.name || 'Unknown',
        sku: m.product?.sku || '',
        purchased: 0,
        sold: 0,
        returned: 0,
        damagedOrExpired: 0,
        netChange: 0,
      };
      const absQ = Math.abs(Number(m.quantity || 0));
      if (m.type === 'purchase') entry.purchased += absQ;
      else if (m.type === 'sale') entry.sold += absQ;
      else if (m.type === 'return') entry.returned += absQ;
      else if (m.type === 'damage' || m.type === 'expired_writeoff') entry.damagedOrExpired += absQ;
      entry.netChange += Number(m.quantity || 0);
      summaryMap.set(pid, entry);
    });

    res.json({
      movements,
      productSummary: Array.from(summaryMap.values()).sort((a, b) => b.sold - a.sold),
    });
  })
);

router.post(
  '/',
  authorize('admin', 'inventory_manager', 'staff'),
  asyncHandler(async (req, res) => {
    const data = movementSchema.parse(req.body);
    const product = await Product.findById(data.productId);
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    // Outbound movements use strict FEFO allocator (blocks expired batches!)
    if (data.type === 'sale' || data.type === 'damage') {
      const result = await executeFefoIssue({
        productId: product._id,
        quantity: data.quantity,
        type: data.type,
        reference: data.reference,
        notes: data.notes,
        performedBy: req.user.name,
        unitPriceOverride: data.unitPrice,
        isSample: false,
      });
      return res.status(201).json(result);
    }

    // Inbound movements (purchase, return, positive adjustment) create/add batch stock
    if (data.type === 'purchase' || data.type === 'return' || data.type === 'adjustment') {
      const unitPrice = data.unitPrice != null ? data.unitPrice : data.type === 'purchase' ? product.unitCost : product.sellingPrice;
      const mfg = data.manufacturingDate ? new Date(data.manufacturingDate) : new Date();
      const exp = data.expiryDate
        ? new Date(data.expiryDate)
        : new Date(Date.now() + (product.shelfLifeDays || 180) * 86400000);
      const batchNo = (data.batchNumber || `${product.sku.split('-')[0]}-${String(Date.now()).slice(-5)}`).toUpperCase();

      const batch = await Batch.create({
        product: product._id,
        supplier: product.supplier,
        batchNumber: batchNo,
        quantity: data.quantity,
        initialQuantity: data.quantity,
        manufacturingDate: mfg,
        expiryDate: exp,
        purchasePrice: product.unitCost,
        warehouseLocation: 'Main Warehouse',
        status: 'active',
        isSample: false,
      });

      const mv = await StockMovement.create({
        product: product._id,
        batch: batch._id,
        batchNumber: batch.batchNumber,
        type: data.type,
        quantity: data.quantity,
        absQuantity: data.quantity,
        unitPrice,
        totalValue: round(data.quantity * unitPrice, 2),
        reference: data.reference || `${data.type.toUpperCase()}-${String(Date.now()).slice(-5)}`,
        notes: data.notes || `${data.type} recorded`,
        performedBy: req.user.name,
        movementDate: new Date(),
        isSample: false,
      });

      await syncProductMetrics(product._id, { refreshDemandFromSales: false });
      return res.status(201).json({ movement: mv, batch });
    }

    // expired_writeoff targets expired batches explicitly
    const expiredBatches = await Batch.find({ product: product._id, status: 'expired', quantity: { $gt: 0 } }).sort({ expiryDate: 1 });
    let rem = data.quantity;
    const movements = [];
    for (const b of expiredBatches) {
      if (rem <= 0) break;
      const take = Math.min(b.quantity, rem);
      b.quantity -= take;
      if (b.quantity === 0) b.status = 'depleted';
      await b.save();
      const mv = await StockMovement.create({
        product: product._id,
        batch: b._id,
        batchNumber: b.batchNumber,
        type: 'expired_writeoff',
        quantity: -take,
        absQuantity: take,
        unitPrice: b.purchasePrice,
        totalValue: round(take * b.purchasePrice, 2),
        reference: data.reference || `WO-${b.batchNumber}`,
        notes: data.notes || 'Expired stock write-off',
        performedBy: req.user.name,
        movementDate: new Date(),
        isSample: false,
      });
      movements.push(mv);
      rem -= take;
    }
    if (movements.length === 0) {
      return res.status(400).json({ error: 'No expired batches with stock available to write off.' });
    }
    await syncProductMetrics(product._id, { refreshDemandFromSales: false });
    res.status(201).json({ movements });
  })
);

module.exports = router;
