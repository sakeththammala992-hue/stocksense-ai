const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    contactPerson: { type: String, default: '' },
    email: { type: String, default: '' },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    leadTimeDays: { type: Number, required: true, min: 1, default: 7 },
    leadTimeStdDev: { type: Number, default: 1.5, min: 0 },
    onTimeRate: { type: Number, default: 92, min: 0, max: 100 },
    rating: { type: Number, default: 4.3, min: 0, max: 5 },
    paymentTerms: { type: String, default: 'Net 30' },
    priceIndex: { type: Number, default: 1.0 },
    notes: { type: String, default: '' },
    active: { type: Boolean, default: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseSupplier = mongoose.model('Supplier', supplierSchema);
module.exports = createModel(MongooseSupplier);
