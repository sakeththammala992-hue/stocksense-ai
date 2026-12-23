const express = require('express');
const { Product, Batch, Supplier, PurchaseOrder } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { getExpiryStatus, round } = require('../utils/calculations');
const { toCsv } = require('../utils/csv');

const router = express.Router();
router.use(authenticate);

async function buildReportData(type) {
  const [products, batches, suppliers, orders] = await Promise.all([
    Product.find({ active: true }).populate('supplier', 'name code leadTimeDays onTimeRate').lean(),
    Batch.find({ quantity: { $gt: 0 } }).populate('product', 'name sku category unitCost sellingPrice').sort({ expiryDate: 1 }).lean(),
    Supplier.find({ active: true }).lean(),
    PurchaseOrder.find({}).populate('supplier', 'name code').lean(),
  ]);

  const now = new Date();

  if (type === 'expiry') {
    const rows = batches.map((b) => {
      const exp = getExpiryStatus(b.expiryDate, now);
      return {
        sku: b.product?.sku || '',
        productName: b.product?.name || 'Unknown',
        category: b.product?.category || '',
        batchNumber: b.batchNumber,
        quantity: b.quantity,
        expiryDate: new Date(b.expiryDate).toISOString().slice(0, 10),
        daysToExpiry: exp.daysToExpiry,
        status: exp.label,
        stockValue: round(b.quantity * b.purchasePrice, 2),
        location: b.warehouseLocation,
      };
    });
    return {
      title: 'Expiry & Batch Risk Report',
      columns: [
        { label: 'SKU', key: 'sku' },
        { label: 'Product', key: 'productName' },
        { label: 'Batch #', key: 'batchNumber' },
        { label: 'Qty', key: 'quantity' },
        { label: 'Expiry Date', key: 'expiryDate' },
        { label: 'Days Left', key: 'daysToExpiry' },
        { label: 'Status', key: 'status' },
        { label: 'Value ($)', key: 'stockValue' },
      ],
      rows,
      summary: {
        totalBatches: rows.length,
        expiredCount: rows.filter((r) => r.daysToExpiry <= 0).length,
        expiringSoonCount: rows.filter((r) => r.daysToExpiry > 0 && r.daysToExpiry <= 30).length,
        atRiskValue: round(rows.filter((r) => r.daysToExpiry <= 30).reduce((s, r) => s + r.stockValue, 0), 2),
      },
    };
  }

  if (type === 'low-stock') {
    const rows = products
      .filter((p) => p.usableStock <= p.reorderPoint)
      .map((p) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        supplier: p.supplier?.name || 'Unassigned',
        usableStock: p.usableStock,
        reorderPoint: p.reorderPoint,
        safetyStock: p.safetyStock,
        eoq: p.eoq,
        deficit: Math.max(0, p.reorderPoint - p.usableStock),
        estOrderCost: round(p.eoq * p.unitCost, 2),
      }));
    return {
      title: 'Low-Stock & Replenishment Report',
      columns: [
        { label: 'SKU', key: 'sku' },
        { label: 'Product', key: 'name' },
        { label: 'Supplier', key: 'supplier' },
        { label: 'Usable', key: 'usableStock' },
        { label: 'ROP', key: 'reorderPoint' },
        { label: 'Safety Stock', key: 'safetyStock' },
        { label: 'EOQ', key: 'eoq' },
        { label: 'Est. Cost ($)', key: 'estOrderCost' },
      ],
      rows,
      summary: {
        lowStockItems: rows.length,
        outOfStockItems: rows.filter((r) => r.usableStock <= 0).length,
        totalReorderCost: round(rows.reduce((s, r) => s + r.estOrderCost, 0), 2),
      },
    };
  }

  if (type === 'suppliers') {
    const rows = suppliers.map((s) => {
      const sid = String(s._id);
      const poList = orders.filter((o) => String(o.supplier?._id || o.supplier) === sid);
      const spend = poList.filter((o) => o.status !== 'cancelled').reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
      return {
        code: s.code,
        name: s.name,
        contact: s.contactPerson,
        leadTimeDays: s.leadTimeDays,
        onTimeRate: `${s.onTimeRate}%`,
        rating: s.rating,
        poCount: poList.length,
        totalSpend: round(spend, 2),
        paymentTerms: s.paymentTerms,
      };
    });
    return {
      title: 'Purchase & Supplier Performance Report',
      columns: [
        { label: 'Code', key: 'code' },
        { label: 'Supplier', key: 'name' },
        { label: 'Lead Time (d)', key: 'leadTimeDays' },
        { label: 'On-Time Rate', key: 'onTimeRate' },
        { label: 'Rating', key: 'rating' },
        { label: 'PO Count', key: 'poCount' },
        { label: 'Total Spend ($)', key: 'totalSpend' },
        { label: 'Terms', key: 'paymentTerms' },
      ],
      rows,
      summary: {
        totalSuppliers: rows.length,
        totalOrders: orders.length,
        totalSpend: round(rows.reduce((s, r) => s + r.totalSpend, 0), 2),
      },
    };
  }

  // Default: inventory & valuation report
  const rows = products.map((p) => {
    const costVal = round(p.usableStock * p.unitCost, 2);
    const retailVal = round(p.usableStock * p.sellingPrice, 2);
    return {
      sku: p.sku,
      name: p.name,
      category: p.category,
      usableStock: p.usableStock,
      expiredStock: p.expiredStock,
      unitCost: p.unitCost,
      sellingPrice: p.sellingPrice,
      costValue: costVal,
      retailValue: retailVal,
      potentialMargin: round(retailVal - costVal, 2),
      dataType: p.isSample ? 'SAMPLE' : 'LIVE',
    };
  });

  return {
    title: 'Inventory Valuation Report',
    columns: [
      { label: 'SKU', key: 'sku' },
      { label: 'Product', key: 'name' },
      { label: 'Category', key: 'category' },
      { label: 'Usable', key: 'usableStock' },
      { label: 'Expired', key: 'expiredStock' },
      { label: 'Unit Cost ($)', key: 'unitCost' },
      { label: 'Cost Value ($)', key: 'costValue' },
      { label: 'Retail Value ($)', key: 'retailValue' },
      { label: 'Data Type', key: 'dataType' },
    ],
    rows,
    summary: {
      totalSkus: rows.length,
      totalCostValue: round(rows.reduce((s, r) => s + r.costValue, 0), 2),
      totalRetailValue: round(rows.reduce((s, r) => s + r.retailValue, 0), 2),
      totalPotentialMargin: round(rows.reduce((s, r) => s + r.potentialMargin, 0), 2),
    },
  };
}

router.get(
  '/:type',
  asyncHandler(async (req, res) => {
    const report = await buildReportData(req.params.type);
    if (req.query.format === 'csv') {
      const csv = toCsv(report.columns, report.rows);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="stocksense-${req.params.type}-report.csv"`);
      return res.send(csv);
    }
    res.json(report);
  })
);

module.exports = router;
