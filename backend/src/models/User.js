const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['admin', 'inventory_manager', 'staff', 'viewer'],
      default: 'viewer',
    },
    department: { type: String, default: 'Operations' },
    active: { type: Boolean, default: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseUser = mongoose.model('User', userSchema);
module.exports = createModel(MongooseUser);
