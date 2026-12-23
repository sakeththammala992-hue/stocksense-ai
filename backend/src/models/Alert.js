const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const alertSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['low_stock', 'out_of_stock', 'expiring_soon', 'expired', 'reorder_recommended', 'po_overdue'],
      required: true,
    },
    severity: {
      type: String,
      enum: ['critical', 'warning', 'info'],
      default: 'warning',
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null },
    dedupeKey: { type: String, index: true },
    acknowledged: { type: Boolean, default: false },
    acknowledgedBy: { type: String, default: '' },
    acknowledgedAt: { type: Date, default: null },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseAlert = mongoose.model('Alert', alertSchema);
module.exports = createModel(MongooseAlert);
