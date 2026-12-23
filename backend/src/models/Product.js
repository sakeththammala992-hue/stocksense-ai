const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    barcode: { type: String, default: '' },
    category: { type: String, required: true, trim: true, default: 'General' },
    description: { type: String, default: '' },
    unit: { type: String, default: 'units' },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    unitCost: { type: Number, required: true, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    orderingCost: { type: Number, default: 50, min: 1 },
    holdingCostRate: { type: Number, default: 0.25, min: 0.01, max: 1 },
    leadTimeDays: { type: Number, default: 7, min: 1 },
    leadTimeStdDev: { type: Number, default: 1.2, min: 0 },
    serviceLevelZ: { type: Number, default: 1.65, min: 0.5, max: 3.5 },
    shelfLifeDays: { type: Number, default: 180, min: 1 },
    avgDailyDemand: { type: Number, default: 5, min: 0 },
    demandStdDev: { type: Number, default: 1.5, min: 0 },
    manualReorderPoint: { type: Number, default: null },
    // Computed / cached summary fields kept in sync by inventoryEngine
    totalStock: { type: Number, default: 0 },
    usableStock: { type: Number, default: 0 },
    expiredStock: { type: Number, default: 0 },
    reorderPoint: { type: Number, default: 0 },
    safetyStock: { type: Number, default: 0 },
    eoq: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseProduct = mongoose.model('Product', productSchema);
module.exports = createModel(MongooseProduct);
