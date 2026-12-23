/**
 * Comprehensive verification test for StockSense AI mathematical engine:
 * - Safety Stock
 * - Reorder Point (ROP)
 * - Economic Order Quantity (EOQ)
 * - FEFO allocation & expired batch blocking
 * - Expiry risk scoring & clearance pricing
 * - Automated replenishment with shelf-life capping
 */

const assert = require('assert');
const {
  calculateSafetyStock,
  calculateReorderPoint,
  calculateEOQ,
  allocateFEFO,
  calculateExpiryRisk,
  calculateReplenishmentRecommendation,
} = require('../utils/calculations');

console.log('Running StockSense AI Engine Unit Tests...\n');

// 1. Safety Stock
const ss = calculateSafetyStock({
  avgDailyDemand: 20,
  demandStdDev: 4,
  leadTimeDays: 9,
  leadTimeStdDev: 1,
  serviceLevelZ: 1.65,
});
// Expected: 1.65 * sqrt(9*16 + 400*1) = 1.65 * sqrt(544) = 1.65 * 23.3238 = 38.48 -> ceil = 39
assert.strictEqual(ss.value, 39, `Expected SS=39, got ${ss.value}`);
console.log(`PASS: Safety Stock = ${ss.value} (${ss.formula})`);

// 2. Reorder Point
const rop = calculateReorderPoint({
  avgDailyDemand: 20,
  leadTimeDays: 9,
  safetyStock: ss.value,
});
assert.strictEqual(rop.value, 219, `Expected ROP=219, got ${rop.value}`);
console.log(`PASS: Reorder Point = ${rop.value} (${rop.formula})`);

// 3. EOQ
const eoq = calculateEOQ({
  annualDemand: 7300,
  orderingCost: 50,
  unitCost: 10,
  holdingCostRate: 0.25,
});
// Expected: sqrt(2*7300*50 / 2.5) = sqrt(292000) = 540.37 -> ceil = 541
assert.strictEqual(eoq.value, 541, `Expected EOQ=541, got ${eoq.value}`);
console.log(`PASS: EOQ = ${eoq.value} (Orders/yr: ${eoq.ordersPerYear})`);

// 4. FEFO Allocation & Expired Batch Blocking
const now = new Date('2026-12-22T00:00:00Z');
const d = (offset) => new Date(now.getTime() + offset * 86400000).toISOString();
const batches = [
  { _id: 'b-expired', batchNumber: 'EXP-01', quantity: 50, expiryDate: d(-2), status: 'expired' },
  { _id: 'b-late', batchNumber: 'LATE-03', quantity: 60, expiryDate: d(45), status: 'active' },
  { _id: 'b-soon', batchNumber: 'SOON-02', quantity: 40, expiryDate: d(5), status: 'active' },
];
const fefo = allocateFEFO(batches, 55, now);
assert.strictEqual(fefo.canFulfill, true);
assert.strictEqual(fefo.blockedExpiredBatches.length, 1);
assert.strictEqual(fefo.blockedExpiredBatches[0].batchNumber, 'EXP-01');
assert.strictEqual(fefo.allocations[0].batchNumber, 'SOON-02');
assert.strictEqual(fefo.allocations[0].allocatedQty, 40);
assert.strictEqual(fefo.allocations[1].batchNumber, 'LATE-03');
assert.strictEqual(fefo.allocations[1].allocatedQty, 15);
console.log(`PASS: FEFO blocked expired EXP-01 and allocated SOON-02 (40) -> LATE-03 (15)`);

// 5. Expiry Risk Analysis
const risk = calculateExpiryRisk(batches, 5, 10, 20, now);
const expBatchRisk = risk.batchRisks.find((r) => r.batchNumber === 'EXP-01');
const soonBatchRisk = risk.batchRisks.find((r) => r.batchNumber === 'SOON-02');
assert.strictEqual(expBatchRisk.riskLevel, 'expired');
assert.strictEqual(soonBatchRisk.unitsAtRisk, 15); // 5/day * 5d = 25 sold, 15 at risk
assert.ok(soonBatchRisk.recommendedDiscountPct >= 25);
console.log(`PASS: Expiry Risk detected 15 at-risk units on SOON-02, suggested ${soonBatchRisk.recommendedDiscountPct}% discount`);

// 6. Shelf-life capped replenishment recommendation
const rec = calculateReplenishmentRecommendation({
  usableStock: 20,
  incomingPoQty: 0,
  unitsAtRiskExpiring: 0,
  avgDailyDemand: 20,
  demandStdDev: 4,
  leadTimeDays: 3,
  leadTimeStdDev: 0.5,
  serviceLevelZ: 1.65,
  orderingCost: 50,
  unitCost: 2.5,
  holdingCostRate: 0.25,
  shelfLifeDays: 14,
});
assert.strictEqual(rec.needsReorder, true);
assert.strictEqual(rec.shelfLifeCapApplied, true);
console.log(`PASS: Shelf-life guard capped perishable EOQ (${rec.eoq.value}) -> ${rec.recommendedOrderQty} units`);

console.log('\nALL ENGINE TESTS PASSED SUCCESSFULLY.');
