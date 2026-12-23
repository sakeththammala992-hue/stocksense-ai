const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    organizationName: { type: String, default: 'StockSense AI Enterprise' },
    currency: { type: String, default: 'USD' },
    defaultServiceLevelZ: { type: Number, default: 1.65 },
    defaultHoldingCostRate: { type: Number, default: 0.25 },
    defaultOrderingCost: { type: Number, default: 50 },
    expiryWarningDays: { type: [Number], default: [7, 15, 30] },
    autoBlockExpired: { type: Boolean, default: true },
    autoGenerateAlerts: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const MongooseSetting = mongoose.model('Setting', settingSchema);
module.exports = createModel(MongooseSetting);
