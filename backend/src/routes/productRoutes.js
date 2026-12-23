const express = require('express');
const { z } = require('zod');
const { Product, Batch, Supplier } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { syncProductMetrics } = require('../services/inventoryEngine');
const { toCsv, parseCsv } = require('../utils/csv');
const { getExpiryStatus } = require('../utils/calculations');

const router = express.Router();
router.use(authenticate);

const productSchema = z.object({
  name: z.string().min(2).max(120),
  sku: z.string().min(2).max(40),
  barcode: z.string().max(60).optional(),
  category: z.string().min(1).max(60),
  description: z.string().max(400).optional(),
  unit: z.string().max(30).optional(),
  supplier: z.string().nullable().optional(),
  unitCost: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  orderingCost: z.coerce.number().min(1).optional(),
  holdingCostRate: z.coerce.number().min(0.01).max(1).optional(),
  leadTimeDays: z.coerce.number().min(1).max(365).optional(),
  leadTimeStdDev: z.coerce.number().min(0).optional(),
  serviceLevelZ: z.coerce.number().min(0.5).max(3.5).optional(),
  shelfLifeDays: z.coerce.number().min(1).optional(),
  avgDailyDemand: z.coerce.number().min(0).optional(),
  demandStdDev: z.coerce.number().min(0).optional(),
  manualReorderPoint: z.coerce.number().min(0).nullable().optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, category, status, dataType } = req.query;
    const filter = { active: true };
    if (category && category !== 'all') filter.category = category;
    if (dataType === 'sample') filter.isSample = true;
    if (dataType === 'live') filter.isSample = false;

    const [products, batches] = await Promise.all([
      Product.find(filter).populate('supplier', 'name code leadTimeDays').sort({ name: 1 }).lean(),
      Batch.find({ quantity: { $gt: 0 } }).sort({ expiryDate: 1 }).lean(),
    ]);

    const now = new Date();
    const batchesByProduct = new Map();
    batches.forEach((b) => {
      const pid = String(b.product);
      if (!batchesByProduct.has(pid)) batchesByProduct.set(pid, []);
      batchesByProduct.get(pid).push({ ...b, expiryInfo: getExpiryStatus(b.expiryDate, now) });
    });

    let enriched = products.map((p) => {
      const pBatches = batchesByProduct.get(String(p._id)) || [];
      const activeBatches = pBatches.filter((b) => b.expiryInfo.daysToExpiry > 0);
      const nearestExpiry = activeBatches.length > 0 ? activeBatches[0] : pBatches[0] || null;
      const stockStatus =
        p.usableStock <= 0 ? 'out_of_stock' : p.usableStock <= p.reorderPoint ? 'low_stock' : 'in_stock';
      return {
        ...p,
        batchCount: pBatches.length,
        nearestExpiryDate: nearestExpiry ? nearestExpiry.expiryDate : null,
        nearestExpiryDays: nearestExpiry ? nearestExpiry.expiryInfo.daysToExpiry : null,
        nearestExpiryStatus: nearestExpiry ? nearestExpiry.expiryInfo.status : 'none',
        stockStatus,
      };
    });

    if (search) {
      const q = String(search).toLowerCase();
      enriched = enriched.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          p.category.toLowerCase().includes(q)
      );
    }

    if (status && status !== 'all') {
      enriched = enriched.filter((p) => p.stockStatus === status);
    }

    const categories = Array.from(new Set(products.map((p) => p.category))).sort();
    res.json({ products: enriched, categories });
  })
);

router.get(
  '/export/csv',
  asyncHandler(async (req, res) => {
    const products = await Product.find({ active: true }).populate('supplier', 'name code').lean();
    const csv = toCsv(
      [
        { label: 'SKU', key: 'sku' },
        { label: 'Name', key: 'name' },
        { label: 'Barcode', key: 'barcode' },
        { label: 'Category', key: 'category' },
        { label: 'Supplier', value: (r) => r.supplier?.name || '' },
        { label: 'Unit', key: 'unit' },
        { label: 'Unit Cost', key: 'unitCost' },
        { label: 'Selling Price', key: 'sellingPrice' },
        { label: 'Usable Stock', key: 'usableStock' },
        { label: 'Expired Stock', key: 'expiredStock' },
        { label: 'Reorder Point', key: 'reorderPoint' },
        { label: 'Safety Stock', key: 'safetyStock' },
        { label: 'EOQ', key: 'eoq' },
        { label: 'Avg Daily Demand', key: 'avgDailyDemand' },
        { label: 'Lead Time Days', key: 'leadTimeDays' },
        { label: 'Shelf Life Days', key: 'shelfLifeDays' },
        { label: 'Data Type', value: (r) => (r.isSample ? 'SAMPLE' : 'LIVE') },
      ],
      products
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="stocksense-inventory.csv"');
    res.send(csv);
  })
);

router.post(
  '/import/csv',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const { csvText } = z.object({ csvText: z.string().min(5) }).parse(req.body);
    const rows = parseCsv(csvText);
    if (rows.length === 0) return res.status(400).json({ error: 'CSV contains no data rows.' });

    const suppliers = await Supplier.find({}).lean();
    const supByCode = new Map(suppliers.map((s) => [s.code.toUpperCase(), s._id]));
    const supByName = new Map(suppliers.map((s) => [s.name.toLowerCase(), s._id]));

    let created = 0;
    let updated = 0;
    const errors = [];

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      try {
        const sku = (r.sku || '').toUpperCase().trim();
        const name = (r.name || r.product_name || '').trim();
        if (!sku || !name) {
          errors.push(`Row ${i + 2}: missing SKU or Name`);
          continue;
        }
        const supRef =
          supByCode.get((r.supplier_code || '').toUpperCase()) ||
          supByName.get((r.supplier || '').toLowerCase()) ||
          null;

        const payload = {
          name,
          sku,
          barcode: r.barcode || `890${Date.now().toString().slice(-9)}${i}`,
          category: r.category || 'General',
          unit: r.unit || 'units',
          supplier: supRef,
          unitCost: Number(r.unit_cost || r.cost || 1),
          sellingPrice: Number(r.selling_price || r.price || 2),
          leadTimeDays: Number(r.lead_time_days || r.lead_time || 7),
          shelfLifeDays: Number(r.shelf_life_days || r.shelf_life || 180),
          avgDailyDemand: Number(r.avg_daily_demand || r.daily_demand || 5),
          orderingCost: Number(r.ordering_cost || 50),
          holdingCostRate: Number(r.holding_cost_rate || 0.25),
          isSample: false,
        };

        const existing = await Product.findOne({ sku });
        if (existing) {
          await Product.findByIdAndUpdate(existing._id, { $set: payload });
          await syncProductMetrics(existing._id, { refreshDemandFromSales: false });
          updated += 1;
        } else {
          const p = await Product.create(payload);
          await syncProductMetrics(p._id, { refreshDemandFromSales: false });
          created += 1;
        }
      } catch (err) {
        errors.push(`Row ${i + 2}: ${err.message}`);
      }
    }

    res.json({ created, updated, errors, totalRows: rows.length });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id)
      .populate('supplier', 'name code email phone leadTimeDays onTimeRate')
      .lean();
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const batches = await Batch.find({ product: product._id }).sort({ expiryDate: 1 }).lean();
    const now = new Date();
    res.json({
      product,
      batches: batches.map((b) => ({ ...b, expiryInfo: getExpiryStatus(b.expiryDate, now) })),
    });
  })
);

router.post(
  '/',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const data = productSchema.parse(req.body);
    const sku = data.sku.toUpperCase().trim();
    const dup = await Product.findOne({ sku }).lean();
    if (dup) return res.status(409).json({ error: `SKU '${sku}' already exists.` });

    const product = await Product.create({
      ...data,
      sku,
      barcode: data.barcode || `890${Math.floor(1000000000 + Math.random() * 9000000000)}`,
      supplier: data.supplier || null,
      isSample: false,
    });
    const synced = await syncProductMetrics(product._id, { refreshDemandFromSales: false });
    res.status(201).json({ product: synced ? synced.product : product });
  })
);

router.put(
  '/:id',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const data = productSchema.partial().parse(req.body);
    if (data.sku) data.sku = data.sku.toUpperCase().trim();
    const existing = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: data },
      { new: true }
    );
    if (!existing) return res.status(404).json({ error: 'Product not found.' });
    const synced = await syncProductMetrics(existing._id, { refreshDemandFromSales: false });
    res.json({ product: synced ? synced.product : existing });
  })
);

router.delete(
  '/:id',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const removed = await Product.findByIdAndDelete(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Product not found.' });
    await Batch.deleteMany({ product: req.params.id });
    res.json({ message: 'Product and associated batches deleted.' });
  })
);

module.exports = router;
