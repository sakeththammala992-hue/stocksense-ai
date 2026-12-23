const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const stockMovementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', default: null },
    batchNumber: { type: String, default: '' },
    type: {
      type: String,
      enum: ['purchase', 'sale', 'damage', 'return', 'expired_writeoff', 'adjustment'],
      required: true,
      index: true,
    },
    quantity: { type: Number, required: true }, // positive for in, negative for out
    absQuantity: { type: Number, required: true },
    unitPrice: { type: Number, default: 0 },
    totalValue: { type: Number, default: 0 },
    reference: { type: String, default: '' },
    notes: { type: String, default: '' },
    performedBy: { type: String, default: 'System' },
    movementDate: { type: Date, default: Date.now, index: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseStockMovement = mongoose.model('StockMovement', stockMovementSchema);
module.exports = createModel(MongooseStockMovement);
