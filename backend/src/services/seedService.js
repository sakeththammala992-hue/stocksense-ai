/**
 * StockSense AI — Realistic Sample Dataset Seeder
 * Every seeded record is clearly tagged with `isSample: true` so the UI always distinguishes
 * sample demonstration data from live business data.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  User,
  Supplier,
  Product,
  Batch,
  StockMovement,
  PurchaseOrder,
  Alert,
  Setting,
} = require('../models');
const { syncAllProducts } = require('./inventoryEngine');
const { round } = require('../utils/calculations');

// Deterministic 24-hex ObjectId string so seeded records keep identical IDs
// across Vercel serverless cold starts and multiple instances.
function stableId(key) {
  return crypto.createHash('sha256').update(`stocksense:${key}`).digest('hex').slice(0, 24);
}

function daysFromNow(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}

// Deterministic pseudo-random generator for reproducible realistic data
function seededRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

async function seedUsersIfEmpty() {
  const count = await User.countDocuments();
  if (count > 0) return false;

  const users = [
    { _id: stableId('user:admin@stocksense.ai'), name: 'Arjun Mehta', email: 'admin@stocksense.ai', passwordHash: await bcrypt.hash('Admin@123', 10), role: 'admin', department: 'Executive Ops', isSample: true },
    { _id: stableId('user:manager@stocksense.ai'), name: 'Priya Nair', email: 'manager@stocksense.ai', passwordHash: await bcrypt.hash('Manager@123', 10), role: 'inventory_manager', department: 'Supply Chain', isSample: true },
    { _id: stableId('user:staff@stocksense.ai'), name: 'Rohan Kulkarni', email: 'staff@stocksense.ai', passwordHash: await bcrypt.hash('Staff@123', 10), role: 'staff', department: 'Warehouse Floor', isSample: true },
    { _id: stableId('user:viewer@stocksense.ai'), name: 'Elena Brooks', email: 'viewer@stocksense.ai', passwordHash: await bcrypt.hash('Viewer@123', 10), role: 'viewer', department: 'Finance & Audit', isSample: true },
  ];
  await User.insertMany(users);
  return true;
}

async function seedSettingsIfEmpty() {
  const existing = await Setting.findOne({ key: 'global' });
  if (!existing) {
    await Setting.create({
      key: 'global',
      organizationName: 'StockSense AI Enterprise',
      currency: 'USD',
      defaultServiceLevelZ: 1.65,
      defaultHoldingCostRate: 0.25,
      defaultOrderingCost: 50,
      expiryWarningDays: [7, 15, 30],
      autoBlockExpired: true,
      autoGenerateAlerts: true,
    });
  }
}

async function seedSampleData({ reset = false } = {}) {
  await seedUsersIfEmpty();
  await seedSettingsIfEmpty();

  if (reset) {
    await Promise.all([
      Alert.deleteMany({ isSample: true }),
      PurchaseOrder.deleteMany({ isSample: true }),
      StockMovement.deleteMany({ isSample: true }),
      Batch.deleteMany({ isSample: true }),
      Product.deleteMany({ isSample: true }),
      Supplier.deleteMany({ isSample: true }),
    ]);
  }

  const existingProducts = await Product.countDocuments();
  if (existingProducts > 0 && !reset) {
    return { seeded: false, message: 'Sample data already present.' };
  }

  const suppliers = await Supplier.insertMany([
    {
      _id: stableId('supplier:SUP-FVD'),
      name: 'FreshValley Dairy Co.',
      code: 'SUP-FVD',
      contactPerson: 'Suresh Menon',
      email: 'orders@freshvalley.example',
      phone: '+1-555-0142',
      address: '210 Meadowbrook Rd, Portland, OR',
      leadTimeDays: 3,
      leadTimeStdDev: 0.6,
      onTimeRate: 96,
      rating: 4.8,
      paymentTerms: 'Net 15',
      priceIndex: 0.96,
      notes: 'Cold-chain certified regional dairy distributor.',
      isSample: true,
    },
    {
      _id: stableId('supplier:SUP-MCB'),
      name: 'MediCore BioPharma Supply',
      code: 'SUP-MCB',
      contactPerson: 'Dr. Kavita Rao',
      email: 'procurement@medicore.example',
      phone: '+1-555-0198',
      address: '880 Innovation Blvd, Boston, MA',
      leadTimeDays: 7,
      leadTimeStdDev: 1.4,
      onTimeRate: 94,
      rating: 4.7,
      paymentTerms: 'Net 30',
      priceIndex: 1.02,
      notes: 'GMP-compliant OTC & clinical cold-chain supplier.',
      isSample: true,
    },
    {
      _id: stableId('supplier:SUP-ABL'),
      name: 'Apex Beverage Logistics',
      code: 'SUP-ABL',
      contactPerson: 'Marcus Chen',
      email: 'supply@apexbev.example',
      phone: '+1-555-0174',
      address: '142 Harbor Way, Seattle, WA',
      leadTimeDays: 5,
      leadTimeStdDev: 1.1,
      onTimeRate: 89,
      rating: 4.2,
      paymentTerms: 'Net 30',
      priceIndex: 0.94,
      notes: 'High-volume functional beverages and cold-pressed juices.',
      isSample: true,
    },
    {
      _id: stableId('supplier:SUP-GLO'),
      name: 'GreenLeaf Organic Wholesale',
      code: 'SUP-GLO',
      contactPerson: 'Hannah Morales',
      email: 'desk@greenleaf.example',
      phone: '+1-555-0123',
      address: '45 Orchard Ave, Austin, TX',
      leadTimeDays: 10,
      leadTimeStdDev: 2.2,
      onTimeRate: 84,
      rating: 4.0,
      paymentTerms: 'Net 45',
      priceIndex: 0.91,
      notes: 'Organic pantry staples, bulk nuts, and artisanal goods.',
      isSample: true,
    },
    {
      _id: stableId('supplier:SUP-CHD'),
      name: 'CryoHealth Diagnostics Ltd.',
      code: 'SUP-CHD',
      contactPerson: 'David Park',
      email: 'fulfillment@cryohealth.example',
      phone: '+1-555-0166',
      address: '305 Science Park Dr, San Diego, CA',
      leadTimeDays: 12,
      leadTimeStdDev: 2.5,
      onTimeRate: 91,
      rating: 4.5,
      paymentTerms: 'Net 30',
      priceIndex: 1.08,
      notes: 'Diagnostic kits, insulin pens, and sterile consumables.',
      isSample: true,
    },
  ]);

  const supMap = Object.fromEntries(suppliers.map((s) => [s.code, s]));

  const productDefs = [
    {
      name: 'Organic Whole Milk (1L)', sku: 'DRY-MLK-101', barcode: '8901012301015', category: 'Dairy & Fresh',
      unit: 'cartons', supplier: supMap['SUP-FVD']._id, unitCost: 2.4, sellingPrice: 4.2, orderingCost: 35,
      holdingCostRate: 0.30, leadTimeDays: 3, leadTimeStdDev: 0.6, serviceLevelZ: 1.65, shelfLifeDays: 18,
      baseDemand: 28, trend: 0.08, weekendBoost: 1.32,
      batches: [
        { batchNumber: 'MLK-2612-A', qty: 42, initQty: 120, mfg: -19, exp: -2 },  // EXPIRED
        { batchNumber: 'MLK-2612-B', qty: 95, initQty: 180, mfg: -14, exp: 4 },   // ≤ 7d
        { batchNumber: 'MLK-2612-C', qty: 110, initQty: 140, mfg: -5, exp: 14 },  // ≤ 15d
      ],
    },
    {
      name: 'Greek Yogurt Tub (500g)', sku: 'DRY-YGT-102', barcode: '8901012301022', category: 'Dairy & Fresh',
      unit: 'tubs', supplier: supMap['SUP-FVD']._id, unitCost: 2.8, sellingPrice: 5.5, orderingCost: 40,
      holdingCostRate: 0.28, leadTimeDays: 3, leadTimeStdDev: 0.7, serviceLevelZ: 1.65, shelfLifeDays: 28,
      baseDemand: 18, trend: 0.05, weekendBoost: 1.25,
      batches: [
        { batchNumber: 'YGT-2612-A', qty: 80, initQty: 120, mfg: -22, exp: 6 },   // ≤ 7d (high risk!)
        { batchNumber: 'YGT-2612-B', qty: 65, initQty: 80, mfg: -6, exp: 22 },    // ≤ 30d
      ],
    },
    {
      name: 'Amoxicillin 500mg Capsules', sku: 'PHR-AMX-201', barcode: '8902014502018', category: 'Pharmaceuticals',
      unit: 'packs', supplier: supMap['SUP-MCB']._id, unitCost: 6.5, sellingPrice: 14.0, orderingCost: 65,
      holdingCostRate: 0.22, leadTimeDays: 7, leadTimeStdDev: 1.4, serviceLevelZ: 1.96, shelfLifeDays: 365,
      baseDemand: 14, trend: 0.04, weekendBoost: 0.78,
      batches: [
        { batchNumber: 'AMX-2501-A', qty: 35, initQty: 200, mfg: -340, exp: 25 }, // ≤ 30d
        { batchNumber: 'AMX-2606-B', qty: 48, initQty: 150, mfg: -140, exp: 220 },
      ],
    },
    {
      name: 'Vitamin D3 2000 IU Softgels', sku: 'PHR-VTD-202', barcode: '8902014502025', category: 'Pharmaceuticals',
      unit: 'bottles', supplier: supMap['SUP-MCB']._id, unitCost: 5.2, sellingPrice: 12.9, orderingCost: 55,
      holdingCostRate: 0.20, leadTimeDays: 7, leadTimeStdDev: 1.2, serviceLevelZ: 1.65, shelfLifeDays: 365,
      baseDemand: 12, trend: 0.07, weekendBoost: 0.90,
      batches: [
        { batchNumber: 'VTD-2603-A', qty: 18, initQty: 150, mfg: -180, exp: 185 },
        { batchNumber: 'VTD-2609-B', qty: 180, initQty: 200, mfg: -60, exp: 310 },
      ],
    },
    {
      name: 'Cold-Pressed Orange Juice', sku: 'BEV-OJ-301', barcode: '8903018803011', category: 'Beverages',
      unit: 'bottles', supplier: supMap['SUP-ABL']._id, unitCost: 1.9, sellingPrice: 4.5, orderingCost: 45,
      holdingCostRate: 0.28, leadTimeDays: 5, leadTimeStdDev: 1.1, serviceLevelZ: 1.65, shelfLifeDays: 21,
      baseDemand: 24, trend: 0.10, weekendBoost: 1.40,
      batches: [
        { batchNumber: 'OJ-2612-01', qty: 26, initQty: 100, mfg: -23, exp: -1 },  // EXPIRED
        { batchNumber: 'OJ-2612-02', qty: 130, initQty: 160, mfg: -12, exp: 9 },  // ≤ 15d
      ],
    },
    {
      name: 'Electrolyte Recovery Drink', sku: 'BEV-ELC-302', barcode: '8903018803028', category: 'Beverages',
      unit: 'bottles', supplier: supMap['SUP-ABL']._id, unitCost: 1.4, sellingPrice: 3.4, orderingCost: 40,
      holdingCostRate: 0.24, leadTimeDays: 5, leadTimeStdDev: 1.0, serviceLevelZ: 1.65, shelfLifeDays: 180,
      baseDemand: 22, trend: 0.06, weekendBoost: 1.35,
      batches: [
        { batchNumber: 'ELC-2609-A', qty: 45, initQty: 200, mfg: -100, exp: 80 },
        // Low stock! triggers reorder
      ],
    },
    {
      name: 'Probiotic Kombucha Ginger', sku: 'BEV-KMB-303', barcode: '8903018803035', category: 'Beverages',
      unit: 'cans', supplier: supMap['SUP-ABL']._id, unitCost: 1.75, sellingPrice: 3.95, orderingCost: 42,
      holdingCostRate: 0.25, leadTimeDays: 5, leadTimeStdDev: 1.2, serviceLevelZ: 1.65, shelfLifeDays: 45,
      baseDemand: 15, trend: 0.02, weekendBoost: 1.22,
      batches: [
        { batchNumber: 'KMB-2611-A', qty: 145, initQty: 180, mfg: -32, exp: 13 }, // ≤ 15d
        { batchNumber: 'KMB-2612-B', qty: 90, initQty: 90, mfg: -8, exp: 37 },
      ],
    },
    {
      name: 'Almond Butter Organic (350g)', sku: 'PNT-ALM-401', barcode: '8904017704014', category: 'Organic Pantry',
      unit: 'jars', supplier: supMap['SUP-GLO']._id, unitCost: 5.8, sellingPrice: 11.5, orderingCost: 60,
      holdingCostRate: 0.20, leadTimeDays: 10, leadTimeStdDev: 2.2, serviceLevelZ: 1.65, shelfLifeDays: 240,
      baseDemand: 8, trend: 0.03, weekendBoost: 1.15,
      batches: [
        { batchNumber: 'ALM-2605-A', qty: 32, initQty: 120, mfg: -215, exp: 26 }, // ≤ 30d + low stock
        { batchNumber: 'ALM-2608-B', qty: 24, initQty: 80, mfg: -110, exp: 130 },
      ],
    },
    {
      name: 'Gluten-Free Oat Granola', sku: 'PNT-GRN-402', barcode: '8904017704021', category: 'Organic Pantry',
      unit: 'bags', supplier: supMap['SUP-GLO']._id, unitCost: 3.6, sellingPrice: 7.4, orderingCost: 50,
      holdingCostRate: 0.22, leadTimeDays: 10, leadTimeStdDev: 2.0, serviceLevelZ: 1.65, shelfLifeDays: 150,
      baseDemand: 11, trend: -0.02, weekendBoost: 1.18,
      batches: [
        { batchNumber: 'GRN-2607-A', qty: 140, initQty: 200, mfg: -95, exp: 55 },
        { batchNumber: 'GRN-2610-B', qty: 120, initQty: 120, mfg: -30, exp: 120 },
      ],
    },
    {
      name: 'Raw Manuka Honey (250g)', sku: 'PNT-HNY-403', barcode: '8904017704038', category: 'Organic Pantry',
      unit: 'jars', supplier: supMap['SUP-GLO']._id, unitCost: 14.5, sellingPrice: 28.0, orderingCost: 70,
      holdingCostRate: 0.18, leadTimeDays: 10, leadTimeStdDev: 2.4, serviceLevelZ: 1.88, shelfLifeDays: 540,
      baseDemand: 5, trend: 0.04, weekendBoost: 1.10,
      batches: [
        { batchNumber: 'HNY-2604-A', qty: 22, initQty: 80, mfg: -180, exp: 360 }, // Low stock
      ],
    },
    {
      name: 'Rapid Flu/COVID Combo Kit', sku: 'MED-KIT-501', barcode: '8905019905017', category: 'Cold-Chain Medical',
      unit: 'kits', supplier: supMap['SUP-CHD']._id, unitCost: 8.2, sellingPrice: 18.5, orderingCost: 85,
      holdingCostRate: 0.24, leadTimeDays: 12, leadTimeStdDev: 2.5, serviceLevelZ: 1.96, shelfLifeDays: 270,
      baseDemand: 10, trend: 0.09, weekendBoost: 0.85,
      batches: [
        { batchNumber: 'KIT-2604-A', qty: 75, initQty: 150, mfg: -265, exp: 5 },   // ≤ 7d critical
        { batchNumber: 'KIT-2609-B', qty: 55, initQty: 120, mfg: -90, exp: 180 },
      ],
    },
    {
      name: 'Sterile Saline Solution 500ml', sku: 'MED-SAL-502', barcode: '8905019905024', category: 'Cold-Chain Medical',
      unit: 'bottles', supplier: supMap['SUP-CHD']._id, unitCost: 2.1, sellingPrice: 5.0, orderingCost: 60,
      holdingCostRate: 0.20, leadTimeDays: 12, leadTimeStdDev: 2.1, serviceLevelZ: 2.05, shelfLifeDays: 365,
      baseDemand: 16, trend: 0.01, weekendBoost: 0.88,
      batches: [
        { batchNumber: 'SAL-2601-A', qty: 0, initQty: 120, mfg: -200, exp: 160 }, // OUT OF STOCK
        { batchNumber: 'SAL-2512-EXP', qty: 19, initQty: 60, mfg: -370, exp: -4 }, // EXPIRED ONLY
      ],
    },
    {
      name: 'Pediatric Paracetamol Syrup', sku: 'PHR-PRC-203', barcode: '8902014502032', category: 'Pharmaceuticals',
      unit: 'bottles', supplier: supMap['SUP-MCB']._id, unitCost: 3.1, sellingPrice: 7.2, orderingCost: 50,
      holdingCostRate: 0.22, leadTimeDays: 7, leadTimeStdDev: 1.5, serviceLevelZ: 1.96, shelfLifeDays: 365,
      baseDemand: 13, trend: 0.03, weekendBoost: 0.82,
      batches: [
        { batchNumber: 'PRC-2602-A', qty: 88, initQty: 160, mfg: -220, exp: 145 },
        { batchNumber: 'PRC-2608-B', qty: 150, initQty: 150, mfg: -60, exp: 305 },
      ],
    },
    {
      name: 'Fresh Artisan Sourdough Loaf', sku: 'DRY-SRD-103', barcode: '8901012301039', category: 'Dairy & Fresh',
      unit: 'loaves', supplier: supMap['SUP-FVD']._id, unitCost: 2.2, sellingPrice: 5.8, orderingCost: 30,
      holdingCostRate: 0.35, leadTimeDays: 2, leadTimeStdDev: 0.5, serviceLevelZ: 1.65, shelfLifeDays: 10,
      baseDemand: 20, trend: 0.04, weekendBoost: 1.45,
      batches: [
        { batchNumber: 'SRD-2612-A', qty: 30, initQty: 60, mfg: -7, exp: 3 },    // ≤ 7d
        { batchNumber: 'SRD-2612-B', qty: 18, initQty: 40, mfg: -2, exp: 8 },    // ≤ 15d
      ],
    },
  ];

  const createdProducts = [];
  const rand = seededRandom(20261222);

  for (let pIdx = 0; pIdx < productDefs.length; pIdx += 1) {
    const def = productDefs[pIdx];
    const product = await Product.create({
      _id: stableId(`product:${def.sku}`),
      name: def.name,
      sku: def.sku,
      barcode: def.barcode,
      category: def.category,
      description: `Managed perishable/regulated SKU (${def.category}) with FEFO & AI demand tracking.`,
      unit: def.unit,
      supplier: def.supplier,
      unitCost: def.unitCost,
      sellingPrice: def.sellingPrice,
      orderingCost: def.orderingCost,
      holdingCostRate: def.holdingCostRate,
      leadTimeDays: def.leadTimeDays,
      leadTimeStdDev: def.leadTimeStdDev,
      serviceLevelZ: def.serviceLevelZ,
      shelfLifeDays: def.shelfLifeDays,
      avgDailyDemand: def.baseDemand,
      demandStdDev: round(def.baseDemand * 0.25, 2),
      active: true,
      isSample: true,
    });
    createdProducts.push({ product, def });

    const createdBatches = [];
    for (const b of def.batches) {
      const batch = await Batch.create({
        _id: stableId(`batch:${b.batchNumber}`),
        product: product._id,
        supplier: def.supplier,
        batchNumber: b.batchNumber,
        quantity: b.qty,
        initialQuantity: b.initQty,
        manufacturingDate: daysFromNow(b.mfg),
        expiryDate: daysFromNow(b.exp),
        purchasePrice: def.unitCost,
        warehouseLocation: `Aisle ${String.fromCharCode(65 + (pIdx % 5))}-R${(pIdx % 4) + 1}`,
        status: b.qty === 0 ? 'depleted' : b.exp <= 0 ? 'expired' : 'active',
        isSample: true,
      });
      createdBatches.push(batch);

      // Purchase movement for batch entry
      await StockMovement.create({
        product: product._id,
        batch: batch._id,
        batchNumber: batch.batchNumber,
        type: 'purchase',
        quantity: b.initQty,
        absQuantity: b.initQty,
        unitPrice: def.unitCost,
        totalValue: round(b.initQty * def.unitCost, 2),
        reference: `GRN-${b.batchNumber}`,
        notes: 'Sample initial batch stock receipt',
        performedBy: 'Priya Nair',
        movementDate: daysFromNow(Math.max(-90, b.mfg)),
        isSample: true,
      });
    }

    // Generate 90 days of realistic daily sales history with weekly seasonality + trend + noise
    const movementsBatch = [];
    for (let dayOffset = -89; dayOffset <= 0; dayOffset += 1) {
      const mvDate = daysFromNow(dayOffset);
      const dow = mvDate.getDay();
      const isWeekend = dow === 0 || dow === 6;
      const seasonalFactor = isWeekend ? def.weekendBoost : 0.92 + ((dow === 5 ? 0.14 : dow === 1 ? -0.05 : 0.02));
      const trendFactor = 1 + (def.trend * (dayOffset + 90)) / 90;
      const noise = 0.78 + rand() * 0.44;
      const qty = Math.max(1, Math.round(def.baseDemand * seasonalFactor * trendFactor * noise));

      movementsBatch.push({
        product: product._id,
        batch: createdBatches[0]._id,
        batchNumber: createdBatches[0].batchNumber,
        type: 'sale',
        quantity: -qty,
        absQuantity: qty,
        unitPrice: def.sellingPrice,
        totalValue: round(qty * def.sellingPrice, 2),
        reference: `POS-${String(dayOffset + 90).padStart(3, '0')}-${pIdx + 1}`,
        notes: 'Historical daily POS sales record (sample)',
        performedBy: 'Rohan Kulkarni',
        movementDate: mvDate,
        isSample: true,
      });
    }

    // Add occasional damage / return records for realism
    if (pIdx % 3 === 0) {
      movementsBatch.push({
        product: product._id,
        batch: createdBatches[0]._id,
        batchNumber: createdBatches[0].batchNumber,
        type: 'damage',
        quantity: -Math.max(2, Math.round(def.baseDemand * 0.15)),
        absQuantity: Math.max(2, Math.round(def.baseDemand * 0.15)),
        unitPrice: def.unitCost,
        totalValue: round(Math.max(2, Math.round(def.baseDemand * 0.15)) * def.unitCost, 2),
        reference: `DMG-${pIdx + 101}`,
        notes: 'Transit packaging damage',
        performedBy: 'Rohan Kulkarni',
        movementDate: daysFromNow(-6 - pIdx),
        isSample: true,
      });
    }
    if (pIdx % 4 === 1) {
      movementsBatch.push({
        product: product._id,
        batch: createdBatches[0]._id,
        batchNumber: createdBatches[0].batchNumber,
        type: 'return',
        quantity: 4,
        absQuantity: 4,
        unitPrice: def.sellingPrice,
        totalValue: round(4 * def.sellingPrice, 2),
        reference: `RET-${pIdx + 201}`,
        notes: 'Customer unopened return — inspected & restocked',
        performedBy: 'Rohan Kulkarni',
        movementDate: daysFromNow(-4 - (pIdx % 5)),
        isSample: true,
      });
    }

    await StockMovement.insertMany(movementsBatch);
  }

  // Create realistic Purchase Orders
  const findProd = (sku) => createdProducts.find((x) => x.def.sku === sku).product;
  await PurchaseOrder.insertMany([
    {
      _id: stableId('po:PO-2026-1001'),
      poNumber: 'PO-2026-1001',
      supplier: supMap['SUP-CHD']._id,
      items: [
        {
          product: findProd('MED-SAL-502')._id,
          productName: 'Sterile Saline Solution 500ml',
          sku: 'MED-SAL-502',
          quantity: 350,
          unitCost: 2.1,
          totalCost: 735,
          receivedQuantity: 0,
        },
      ],
      totalAmount: 735,
      status: 'ordered',
      expectedDeliveryDate: daysFromNow(3),
      notes: 'Urgent replenishment for out-of-stock sterile saline.',
      autoGenerated: true,
      createdBy: 'Priya Nair',
      isSample: true,
    },
    {
      _id: stableId('po:PO-2026-1002'),
      poNumber: 'PO-2026-1002',
      supplier: supMap['SUP-MCB']._id,
      items: [
        {
          product: findProd('PHR-AMX-201')._id,
          productName: 'Amoxicillin 500mg Capsules',
          sku: 'PHR-AMX-201',
          quantity: 220,
          unitCost: 6.5,
          totalCost: 1430,
          receivedQuantity: 0,
        },
      ],
      totalAmount: 1430,
      status: 'pending',
      expectedDeliveryDate: daysFromNow(7),
      notes: 'Scheduled replenishment triggered below ROP.',
      autoGenerated: true,
      createdBy: 'StockSense Engine',
      isSample: true,
    },
    {
      _id: stableId('po:PO-2026-1003'),
      poNumber: 'PO-2026-1003',
      supplier: supMap['SUP-FVD']._id,
      items: [
        {
          product: findProd('DRY-MLK-101')._id,
          productName: 'Organic Whole Milk (1L)',
          sku: 'DRY-MLK-101',
          quantity: 140,
          unitCost: 2.4,
          totalCost: 336,
          receivedQuantity: 140,
        },
      ],
      totalAmount: 336,
      status: 'received',
      expectedDeliveryDate: daysFromNow(-5),
      receivedDate: daysFromNow(-5),
      notes: 'Delivered on time via refrigerated truck #4.',
      autoGenerated: false,
      createdBy: 'Priya Nair',
      isSample: true,
    },
    {
      _id: stableId('po:PO-2026-1004'),
      poNumber: 'PO-2026-1004',
      supplier: supMap['SUP-ABL']._id,
      items: [
        {
          product: findProd('BEV-ELC-302')._id,
          productName: 'Electrolyte Recovery Drink',
          sku: 'BEV-ELC-302',
          quantity: 300,
          unitCost: 1.4,
          totalCost: 420,
          receivedQuantity: 300,
        },
      ],
      totalAmount: 420,
      status: 'received',
      expectedDeliveryDate: daysFromNow(-18),
      receivedDate: daysFromNow(-16),
      notes: 'Received 2 days behind schedule.',
      autoGenerated: false,
      createdBy: 'Arjun Mehta',
      isSample: true,
    },
  ]);

  // Synchronize all stock rollups, ROP/SS/EOQ, and automated alerts
  await syncAllProducts({ refreshDemandFromSales: true });

  return {
    seeded: true,
    suppliers: suppliers.length,
    products: createdProducts.length,
    message: 'Realistic sample dataset seeded successfully (all records tagged isSample: true).',
  };
}

module.exports = { seedSampleData, seedUsersIfEmpty, seedSettingsIfEmpty };
