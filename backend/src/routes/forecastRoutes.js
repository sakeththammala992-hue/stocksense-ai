const express = require('express');
const { Product, Batch, ForecastSnapshot } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { getProductDemandHistory } = require('../services/inventoryEngine');
const { runForecast, checkAiHealth } = require('../services/aiClient');
const { getExpiryStatus, calculateReplenishmentRecommendation } = require('../utils/calculations');

const router = express.Router();
router.use(authenticate);

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    const health = await checkAiHealth();
    res.json(health);
  })
);

router.get(
  '/product/:productId',
  asyncHandler(async (req, res) => {
    const horizonDays = Math.max(7, Math.min(90, Number(req.query.horizon) || 30));
    const product = await Product.findById(req.params.productId).lean();
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const [history, batches] = await Promise.all([
      getProductDemandHistory(product._id, 120),
      Batch.find({ product: product._id, quantity: { $gt: 0 } }).lean(),
    ]);

    const now = new Date();
    const expiringWithinHorizon = batches
      .filter((b) => {
        const exp = getExpiryStatus(b.expiryDate, now);
        return exp.daysToExpiry > 0 && exp.daysToExpiry <= horizonDays;
      })
      .reduce((s, b) => s + Number(b.quantity || 0), 0);

    const forecast = await runForecast({
      productId: product._id,
      productName: product.name,
      history,
      horizonDays,
      currentStock: product.usableStock || 0,
      leadTimeDays: product.leadTimeDays || 7,
      safetyStock: product.safetyStock || 0,
      expiringWithinHorizon,
    });

    const optimalPurchase = calculateReplenishmentRecommendation({
      usableStock: product.usableStock || 0,
      incomingPoQty: 0,
      unitsAtRiskExpiring: Math.round(expiringWithinHorizon * 0.4),
      avgDailyDemand: forecast.avg_daily_forecast || product.avgDailyDemand,
      demandStdDev: forecast.demand_std_dev || product.demandStdDev,
      leadTimeDays: product.leadTimeDays || 7,
      leadTimeStdDev: product.leadTimeStdDev || 1.2,
      serviceLevelZ: product.serviceLevelZ || 1.65,
      orderingCost: product.orderingCost || 50,
      unitCost: product.unitCost || 10,
      holdingCostRate: product.holdingCostRate || 0.25,
      shelfLifeDays: product.shelfLifeDays || 180,
    });

    // Save latest snapshot
    await ForecastSnapshot.create({
      product: product._id,
      horizonDays,
      engine: forecast.engine,
      modelUsed: forecast.model_used,
      avgDailyForecast: forecast.avg_daily_forecast,
      demandStdDev: forecast.demand_std_dev,
      metrics: forecast.metrics,
      seasonality: forecast.seasonality,
      dailyForecast: forecast.daily_forecast,
      stockoutProjection: forecast.stockout_projection,
      isSample: product.isSample,
    });

    res.json({
      product: {
        _id: product._id,
        name: product.name,
        sku: product.sku,
        category: product.category,
        unit: product.unit,
        usableStock: product.usableStock,
        reorderPoint: product.reorderPoint,
        safetyStock: product.safetyStock,
        leadTimeDays: product.leadTimeDays,
        unitCost: product.unitCost,
      },
      expiringWithinHorizon,
      forecast,
      optimalPurchase,
    });
  })
);

module.exports = router;
