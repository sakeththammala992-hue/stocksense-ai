const express = require('express');
const { z } = require('zod');
const {
  Setting,
  Product,
  Batch,
  Supplier,
  StockMovement,
  PurchaseOrder,
  Alert,
  ForecastSnapshot,
} = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { seedSampleData } = require('../services/seedService');
const { getMode } = require('../config/db');
const { checkAiHealth } = require('../services/aiClient');

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    let settings = await Setting.findOne({ key: 'global' }).lean();
    if (!settings) {
      settings = await Setting.create({ key: 'global' });
    }
    const aiHealth = await checkAiHealth();
    const [sampleProducts, liveProducts] = await Promise.all([
      Product.countDocuments({ isSample: true }),
      Product.countDocuments({ isSample: false }),
    ]);

    res.json({
      settings,
      systemInfo: {
        dbMode: getMode(),
        aiService: aiHealth,
        sampleProducts,
        liveProducts,
      },
    });
  })
);

router.put(
  '/',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      organizationName: z.string().min(2).max(120).optional(),
      currency: z.string().min(3).max(5).optional(),
      defaultServiceLevelZ: z.coerce.number().min(0.5).max(3.5).optional(),
      defaultHoldingCostRate: z.coerce.number().min(0.01).max(1).optional(),
      defaultOrderingCost: z.coerce.number().min(1).optional(),
      expiryWarningDays: z.array(z.coerce.number().min(1).max(365)).optional(),
      autoBlockExpired: z.boolean().optional(),
      autoGenerateAlerts: z.boolean().optional(),
    });
    const updates = schema.parse(req.body);
    const settings = await Setting.findOneAndUpdate(
      { key: 'global' },
      { $set: updates },
      { upsert: true, new: true }
    );
    res.json({ settings });
  })
);

router.post(
  '/sample-data/reset',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const result = await seedSampleData({ reset: true });
    res.json(result);
  })
);

router.delete(
  '/sample-data',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    await Promise.all([
      Alert.deleteMany({ isSample: true }),
      ForecastSnapshot.deleteMany({ isSample: true }),
      PurchaseOrder.deleteMany({ isSample: true }),
      StockMovement.deleteMany({ isSample: true }),
      Batch.deleteMany({ isSample: true }),
      Product.deleteMany({ isSample: true }),
      Supplier.deleteMany({ isSample: true }),
    ]);
    res.json({ message: 'All sample demo records removed. Live business data and user accounts preserved.' });
  })
);

module.exports = router;
