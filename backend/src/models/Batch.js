const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const batchSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    batchNumber: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
    initialQuantity: { type: Number, required: true, min: 0 },
    manufacturingDate: { type: Date, required: true },
    expiryDate: { type: Date, required: true, index: true },
    purchasePrice: { type: Number, required: true, min: 0 },
    warehouseLocation: { type: String, default: 'Main Warehouse' },
    clearanceDiscountPct: { type: Number, default: 0, min: 0, max: 90 },
    status: {
      type: String,
      enum: ['active', 'quarantined', 'expired', 'depleted'],
      default: 'active',
    },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseBatch = mongoose.model('Batch', batchSchema);
module.exports = createModel(MongooseBatch);
