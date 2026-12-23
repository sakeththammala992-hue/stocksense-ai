/**
 * StockSense AI — Mathematical Inventory Optimization Engine
 * All functions return exact calculated values PLUS their formula, inputs, and explanation
 * for full auditability and UI display.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function daysBetween(fromDate, toDate) {
  const a = new Date(fromDate);
  const b = new Date(toDate);
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function round(val, decimals = 2) {
  const factor = Math.pow(10, decimals);
  return Math.round((Number(val) + Number.EPSILON) * factor) / factor;
}

/**
 * 1. Safety Stock Calculation (combined demand + lead-time variability formula)
 * SS = Z * sqrt( (LT * sigma_d^2) + (d_avg^2 * sigma_LT^2) )
 */
function calculateSafetyStock({
  avgDailyDemand,
  demandStdDev,
  leadTimeDays,
  leadTimeStdDev = 0,
  serviceLevelZ = 1.65,
}) {
  const d = Math.max(0, Number(avgDailyDemand) || 0);
  const sd = Math.max(0, Number(demandStdDev) || d * 0.25);
  const lt = Math.max(1, Number(leadTimeDays) || 7);
  const slt = Math.max(0, Number(leadTimeStdDev) || 0);
  const z = Math.max(0.5, Number(serviceLevelZ) || 1.65);

  const raw = z * Math.sqrt(lt * sd * sd + d * d * slt * slt);
  const value = Math.ceil(raw);

  return {
    value,
    raw: round(raw, 2),
    formula: 'SS = Z × √((LT × σ_d²) + (d̄² × σ_LT²))',
    inputs: {
      serviceLevelZ: round(z, 2),
      leadTimeDays: lt,
      avgDailyDemand: round(d, 2),
      demandStdDev: round(sd, 2),
      leadTimeStdDev: round(slt, 2),
    },
    explanation: `Buffer stock to protect against demand variability (σ_d=${round(sd, 2)}) and supplier delay variability (σ_LT=${round(slt, 2)}) at Z=${round(z, 2)} service level.`,
  };
}

/**
 * 2. Reorder Point Calculation
 * ROP = (Average Daily Demand × Lead Time) + Safety Stock
 */
function calculateReorderPoint({ avgDailyDemand, leadTimeDays, safetyStock }) {
  const d = Math.max(0, Number(avgDailyDemand) || 0);
  const lt = Math.max(1, Number(leadTimeDays) || 7);
  const ss = Math.max(0, Number(safetyStock) || 0);

  const leadTimeDemand = d * lt;
  const value = Math.ceil(leadTimeDemand + ss);

  return {
    value,
    leadTimeDemand: round(leadTimeDemand, 2),
    formula: 'ROP = (Average Daily Demand × Lead Time) + Safety Stock',
    inputs: {
      avgDailyDemand: round(d, 2),
      leadTimeDays: lt,
      safetyStock: ss,
    },
    explanation: `Trigger a replenishment order once usable stock falls to or below ${value} units (${round(leadTimeDemand, 1)} expected lead-time demand + ${ss} safety stock).`,
  };
}

/**
 * 3. Economic Order Quantity (EOQ)
 * EOQ = sqrt( (2 × D × S) / H )
 * Where D = Annual Demand, S = Ordering Cost per PO, H = Annual Holding Cost per unit (unitCost × holdingRate)
 */
function calculateEOQ({
  annualDemand,
  orderingCost = 50,
  unitCost = 10,
  holdingCostRate = 0.25,
}) {
  const D = Math.max(0, Number(annualDemand) || 0);
  const S = Math.max(1, Number(orderingCost) || 50);
  const C = Math.max(0.01, Number(unitCost) || 10);
  const r = Math.max(0.01, Number(holdingCostRate) || 0.25);
  const H = C * r;

  const raw = D > 0 ? Math.sqrt((2 * D * S) / H) : 0;
  const value = Math.max(0, Math.ceil(raw));
  const ordersPerYear = value > 0 ? round(D / value, 1) : 0;
  const totalAnnualOrderingCost = round(ordersPerYear * S, 2);
  const totalAnnualHoldingCost = round((value / 2) * H, 2);

  return {
    value,
    raw: round(raw, 2),
    ordersPerYear,
    cycleDays: ordersPerYear > 0 ? Math.round(365 / ordersPerYear) : 0,
    totalAnnualOrderingCost,
    totalAnnualHoldingCost,
    totalAnnualRelevantCost: round(totalAnnualOrderingCost + totalAnnualHoldingCost, 2),
    formula: 'EOQ = √((2 × D × S) / H), where H = Unit Cost × Holding Rate',
    inputs: {
      annualDemand: round(D, 0),
      orderingCost: round(S, 2),
      unitCost: round(C, 2),
      holdingCostRate: round(r, 2),
      holdingCostPerUnit: round(H, 2),
    },
    explanation: `Minimizes total annual ordering + holding cost at ~${ordersPerYear} orders/year (~${value} units per order).`,
  };
}

/**
 * 4. Classify Expiry Status of a single batch
 */
function getExpiryStatus(expiryDate, referenceDate = new Date()) {
  const dte = daysBetween(referenceDate, expiryDate);
  if (dte <= 0) return { status: 'expired', daysToExpiry: dte, label: 'Expired' };
  if (dte <= 7) return { status: 'expiring_7', daysToExpiry: dte, label: 'Expiring ≤ 7d' };
  if (dte <= 15) return { status: 'expiring_15', daysToExpiry: dte, label: 'Expiring ≤ 15d' };
  if (dte <= 30) return { status: 'expiring_30', daysToExpiry: dte, label: 'Expiring ≤ 30d' };
  return { status: 'fresh', daysToExpiry: dte, label: 'Healthy' };
}

/**
 * 5. FEFO (First Expiry, First Out) Batch Allocation Algorithm
 * Strictly blocks expired batches (daysToExpiry <= 0) from issuance.
 */
function allocateFEFO(batches, requestedQty, referenceDate = new Date()) {
  const qtyNeeded = Math.max(0, Number(requestedQty) || 0);

  const enriched = batches.map((b) => {
    const expiryInfo = getExpiryStatus(b.expiryDate, referenceDate);
    return {
      batch: b,
      batchId: String(b._id || b.id),
      batchNumber: b.batchNumber,
      availableQty: Math.max(0, Number(b.quantity) || 0),
      expiryDate: b.expiryDate,
      ...expiryInfo,
    };
  });

  const blockedExpired = enriched.filter((b) => b.availableQty > 0 && b.daysToExpiry <= 0);
  const eligible = enriched
    .filter((b) => b.availableQty > 0 && b.daysToExpiry > 0 && b.batch.status !== 'quarantined')
    .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));

  let remaining = qtyNeeded;
  const allocations = [];

  for (const item of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(item.availableQty, remaining);
    allocations.push({
      batchId: item.batchId,
      batchNumber: item.batchNumber,
      expiryDate: item.expiryDate,
      daysToExpiry: item.daysToExpiry,
      status: item.status,
      allocatedQty: take,
      remainingAfter: item.availableQty - take,
    });
    remaining -= take;
  }

  const totalEligible = eligible.reduce((s, b) => s + b.availableQty, 0);
  const allocatedTotal = qtyNeeded - remaining;

  return {
    requestedQty: qtyNeeded,
    allocatedTotal,
    shortfallQty: remaining,
    totalEligibleStock: totalEligible,
    canFulfill: remaining === 0,
    allocations,
    blockedExpiredBatches: blockedExpired.map((b) => ({
      batchId: b.batchId,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      quantity: b.availableQty,
      daysToExpiry: b.daysToExpiry,
    })),
    algorithm: 'FEFO (First Expiry, First Out) — expired & quarantined batches strictly excluded',
  };
}

/**
 * 6. Expiry Risk Analysis (JavaScript mirror of Python risk_engine.py for instant sync / fallback)
 */
function calculateExpiryRisk(batches, avgDailyDemand, unitCost, sellingPrice, referenceDate = new Date()) {
  const velocity = Math.max(0, Number(avgDailyDemand) || 0);
  const cost = Math.max(0, Number(unitCost) || 0);
  const price = Math.max(cost, Number(sellingPrice) || cost);

  const sorted = batches
    .filter((b) => (Number(b.quantity) || 0) > 0)
    .map((b) => ({
      ...b,
      ...getExpiryStatus(b.expiryDate, referenceDate),
    }))
    .sort((a, b) => a.daysToExpiry - b.daysToExpiry);

  let cumulativeAhead = 0;
  let totalAtRiskUnits = 0;
  let totalAtRiskValue = 0;

  const batchRisks = sorted.map((b) => {
    const qty = Number(b.quantity) || 0;
    const dte = b.daysToExpiry;
    let expectedSold = 0;
    let atRiskUnits = 0;
    let riskScore = 0;
    let riskLevel = 'low';
    let discountPct = 0;
    let action = 'Normal FEFO rotation';

    if (dte <= 0) {
      atRiskUnits = qty;
      riskScore = 100;
      riskLevel = 'expired';
      action = 'Block issuance immediately & Quarantine / Write-Off';
    } else {
      const totalCapacity = velocity * dte;
      const availableCap = Math.max(0, totalCapacity - cumulativeAhead);
      expectedSold = Math.min(qty, availableCap);
      atRiskUnits = Math.max(0, qty - expectedSold);
      const wasteRatio = qty > 0 ? atRiskUnits / qty : 0;
      const urgency =
        dte <= 7 ? 1.0 : dte <= 15 ? 0.8 : dte <= 30 ? 0.55 : dte <= 60 ? 0.3 : 0.1;
      riskScore = round(Math.min(100, wasteRatio * 70 + urgency * 30), 1);

      if (dte <= 7 && (atRiskUnits > 0 || wasteRatio > 0.1)) {
        riskLevel = 'critical';
        discountPct = wasteRatio > 0.5 ? 40 : 30;
        action = `Flash clearance ${discountPct}% off & prioritize FEFO dispatch`;
      } else if (dte <= 7) {
        riskLevel = 'high';
        discountPct = 20;
        action = 'Apply 20% promotion to guarantee sell-through';
      } else if (dte <= 15 && atRiskUnits > 0) {
        riskLevel = 'high';
        discountPct = wasteRatio > 0.5 ? 25 : 15;
        action = `Bundle / ${discountPct}% discount clearance recommended`;
      } else if (dte <= 30 && atRiskUnits > 0) {
        riskLevel = 'medium';
        discountPct = wasteRatio > 0.4 ? 15 : 10;
        action = `Schedule ${discountPct}% promo & avoid premature over-ordering`;
      } else if (riskScore >= 45) {
        riskLevel = 'medium';
        discountPct = 10;
        action = 'Monitor demand velocity; keep at front of FEFO queue';
      }

      cumulativeAhead += qty;
    }

    const valueAtRisk = round(atRiskUnits * cost, 2);
    const clearancePrice = discountPct > 0 ? round(price * (1 - discountPct / 100), 2) : round(price, 2);

    totalAtRiskUnits += atRiskUnits;
    totalAtRiskValue += valueAtRisk;

    return {
      batchId: String(b._id || b.id),
      batchNumber: b.batchNumber,
      quantity: qty,
      expiryDate: b.expiryDate,
      daysToExpiry: dte,
      expiryStatus: b.status,
      expectedSoldBeforeExpiry: round(expectedSold, 1),
      unitsAtRisk: round(atRiskUnits, 1),
      valueAtRisk,
      riskScore,
      riskLevel,
      recommendedDiscountPct: discountPct,
      recommendedClearancePrice: clearancePrice,
      recommendedAction: action,
    };
  });

  return {
    batchRisks,
    summary: {
      totalUnitsAtRisk: round(totalAtRiskUnits, 1),
      totalValueAtRisk: round(totalAtRiskValue, 2),
      maxRiskScore: Math.max(0, ...batchRisks.map((r) => r.riskScore)),
      dailyDemandVelocity: round(velocity, 2),
    },
  };
}

/**
 * 7. Automated Replenishment Recommendation Engine
 * Combines:
 *  - Usable non-expired stock
 *  - Incoming open Purchase Orders
 *  - Expected units expiring before sell-through (expiry risk adjustment)
 *  - Forecasted average daily demand (or historical average)
 *  - Safety Stock, Reorder Point, and EOQ
 */
function calculateReplenishmentRecommendation({
  usableStock,
  incomingPoQty = 0,
  unitsAtRiskExpiring = 0,
  avgDailyDemand,
  demandStdDev,
  leadTimeDays,
  leadTimeStdDev = 0,
  serviceLevelZ = 1.65,
  orderingCost = 50,
  unitCost = 10,
  holdingCostRate = 0.25,
  shelfLifeDays = 180,
}) {
  const ss = calculateSafetyStock({
    avgDailyDemand,
    demandStdDev,
    leadTimeDays,
    leadTimeStdDev,
    serviceLevelZ,
  });

  const rop = calculateReorderPoint({
    avgDailyDemand,
    leadTimeDays,
    safetyStock: ss.value,
  });

  const annualDemand = Math.max(0, Number(avgDailyDemand) || 0) * 365;
  const eoq = calculateEOQ({
    annualDemand,
    orderingCost,
    unitCost,
    holdingCostRate,
  });

  // Inventory position adjusts for expected waste so expiring stock doesn't mask a real shortage
  const effectiveUsableStock = Math.max(0, usableStock - Math.round(unitsAtRiskExpiring));
  const inventoryPosition = effectiveUsableStock + incomingPoQty;

  const needsReorder = inventoryPosition <= rop.value;
  let recommendedQty = 0;
  let shelfLifeCapApplied = false;
  let maxShelfLifeOrderQty = null;

  if (needsReorder) {
    // Target up to ROP + EOQ (standard (s, Q) replenishment policy), ensuring minimum covers deficit
    const deficitToTarget = Math.max(eoq.value, rop.value + ss.value - inventoryPosition);
    recommendedQty = Math.ceil(deficitToTarget);

    // Expiry-aware guard: never recommend ordering more than can sell within 80% of shelf life!
    if (shelfLifeDays && shelfLifeDays > 0 && avgDailyDemand > 0) {
      maxShelfLifeOrderQty = Math.max(
        Math.ceil(avgDailyDemand * leadTimeDays + ss.value),
        Math.floor(avgDailyDemand * shelfLifeDays * 0.8)
      );
      if (recommendedQty > maxShelfLifeOrderQty) {
        recommendedQty = maxShelfLifeOrderQty;
        shelfLifeCapApplied = true;
      }
    }
  }

  let urgency = 'healthy';
  const daysOfCover = avgDailyDemand > 0 ? round(effectiveUsableStock / avgDailyDemand, 1) : 999;
  if (effectiveUsableStock <= 0) urgency = 'critical';
  else if (effectiveUsableStock <= ss.value) urgency = 'critical';
  else if (inventoryPosition <= rop.value) urgency = 'high';
  else if (inventoryPosition <= rop.value * 1.2) urgency = 'medium';

  const estimatedOrderCost = round(recommendedQty * unitCost, 2);

  return {
    needsReorder,
    urgency,
    effectiveUsableStock,
    usableStock,
    incomingPoQty,
    unitsAtRiskExpiring: round(unitsAtRiskExpiring, 1),
    inventoryPosition,
    daysOfCover,
    safetyStock: ss,
    reorderPoint: rop,
    eoq,
    recommendedOrderQty: recommendedQty,
    estimatedOrderCost,
    shelfLifeCapApplied,
    maxShelfLifeOrderQty,
    formula:
      'Effective Pos = (Usable Stock − Expiring Risk) + Incoming POs; Reorder if ≤ ROP → Qty = min(max(EOQ, ROP+SS−Pos), 0.8 × ShelfLife × d̄)',
  };
}

module.exports = {
  daysBetween,
  round,
  calculateSafetyStock,
  calculateReorderPoint,
  calculateEOQ,
  getExpiryStatus,
  allocateFEFO,
  calculateExpiryRisk,
  calculateReplenishmentRecommendation,
};
