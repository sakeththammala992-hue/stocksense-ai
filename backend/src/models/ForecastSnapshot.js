const mongoose = require('mongoose');
const { createModel } = require('../config/modelAdapter');

const forecastSnapshotSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    horizonDays: { type: Number, default: 30 },
    engine: { type: String, default: 'python-sklearn' },
    modelUsed: { type: String, default: '' },
    avgDailyForecast: { type: Number, default: 0 },
    demandStdDev: { type: Number, default: 0 },
    metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    seasonality: { type: mongoose.Schema.Types.Mixed, default: {} },
    dailyForecast: { type: mongoose.Schema.Types.Mixed, default: [] },
    stockoutProjection: { type: mongoose.Schema.Types.Mixed, default: {} },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const MongooseForecastSnapshot = mongoose.model('ForecastSnapshot', forecastSnapshotSchema);
module.exports = createModel(MongooseForecastSnapshot);
