const express = require('express');
const { Alert } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { severity, type, includeAcknowledged } = req.query;
    const filter = {};
    if (severity && severity !== 'all') filter.severity = severity;
    if (type && type !== 'all') filter.type = type;
    if (includeAcknowledged !== 'true') filter.acknowledged = false;

    const alerts = await Alert.find(filter)
      .populate('product', 'name sku')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ alerts });
  })
);

router.patch(
  '/:id/acknowledge',
  authorize('admin', 'inventory_manager', 'staff'),
  asyncHandler(async (req, res) => {
    const alert = await Alert.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          acknowledged: true,
          acknowledgedBy: req.user.name,
          acknowledgedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!alert) return res.status(404).json({ error: 'Alert not found.' });
    res.json({ alert });
  })
);

router.post(
  '/acknowledge-all',
  authorize('admin', 'inventory_manager'),
  asyncHandler(async (req, res) => {
    const result = await Alert.updateMany(
      { acknowledged: false },
      {
        $set: {
          acknowledged: true,
          acknowledgedBy: req.user.name,
          acknowledgedAt: new Date(),
        },
      }
    );
    res.json({ message: 'All active alerts acknowledged.', modifiedCount: result.modifiedCount });
  })
);

module.exports = router;
