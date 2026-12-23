const express = require('express');
const { z } = require('zod');
const { Supplier, Product, PurchaseOrder } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { round } = require('../utils/calculations');

const router = express.Router();
router.use(authenticate);

const supplierSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(30),
  contactPerson: z.string().max(80).optional(),
  email: z.string().email().or(z.literal('')).optional(),
  phone: z.string().max(40).optional(),
  address: z.string().max(200).optional(),
  leadTimeDays: z.coerce.number().min(1).max(365),
  leadTimeStdDev: z.coerce.number().min(0).optional(),
  onTimeRate: z.coerce.number().min(0).max(100).optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
  paymentTerms: z.string().max(40).optional(),
  priceIndex: z.coerce.number().min(0.1).max(5).optional(),
  notes: z.string().max(300).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [suppliers, products, orders] = await Promise.all([
      Supplier.find({ active: true }).sort({ name: 1 }).lean(),
      Product.find({ active: true }).lean(),
      PurchaseOrder.find({}).lean(),
    ]);

    const enriched = suppliers.map((s) => {
      const sid = String(s._id);
      const linkedProducts = products.filter((p) => String(p.supplier) === sid);
      const supOrders = orders.filter((o) => String(o.supplier) === sid);
      const totalSpend = supOrders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
      const openOrders = supOrders.filter((o) => ['pending', 'ordered'].includes(o.status)).length;
      const receivedOrders = supOrders.filter((o) => o.status === 'received').length;
      const avgUnitCost =
        linkedProducts.length > 0
          ? round(linkedProducts.reduce((sum, p) => sum + Number(p.unitCost || 0), 0) / linkedProducts.length, 2)
          : 0;

      return {
        ...s,
        productCount: linkedProducts.length,
        totalOrders: supOrders.length,
        openOrders,
        receivedOrders,
        totalSpend: round(totalSpend, 2),
        avgUnitCost,
      };
    });

    res.json({ suppliers: enriched });
  })
);

router.post(
  '/',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const data = supplierSchema.parse(req.body);
    const code = data.code.toUpperCase().trim();
    const dup = await Supplier.findOne({ code }).lean();
    if (dup) return res.status(409).json({ error: `Supplier code '${code}' already exists.` });
    const supplier = await Supplier.create({ ...data, code, isSample: false });
    res.status(201).json({ supplier });
  })
);

router.put(
  '/:id',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const data = supplierSchema.partial().parse(req.body);
    if (data.code) data.code = data.code.toUpperCase().trim();
    const supplier = await Supplier.findByIdAndUpdate(req.params.id, { $set: data }, { new: true });
    if (!supplier) return res.status(404).json({ error: 'Supplier not found.' });
    res.json({ supplier });
  })
);

router.delete(
  '/:id',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const removed = await Supplier.findByIdAndDelete(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Supplier not found.' });
    res.json({ message: 'Supplier deleted.' });
  })
);

module.exports = router;
