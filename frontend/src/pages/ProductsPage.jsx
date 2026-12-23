import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Upload,
  QrCode,
  Edit3,
  Trash2,
  Layers,
  Package,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatDate, expiryBadgeTone, canEditInventory, canRecordMovement } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Badge } from '../components/Badge';
import { StockBar } from '../components/StockBar';
import { Modal } from '../components/Modal';
import { BarcodeModal } from '../components/BarcodeModal';
import { LoadingState, EmptyState } from '../components/LoadingState';

const EMPTY_PRODUCT = {
  name: '',
  sku: '',
  barcode: '',
  category: 'Dairy & Fresh',
  unit: 'units',
  supplier: '',
  unitCost: 5,
  sellingPrice: 10,
  orderingCost: 50,
  holdingCostRate: 0.25,
  leadTimeDays: 7,
  serviceLevelZ: 1.65,
  shelfLifeDays: 180,
  avgDailyDemand: 10,
};

export function ProductsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = canEditInventory(user?.role);
  const canBatch = canRecordMovement(user?.role);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);

  const [batchModalProduct, setBatchModalProduct] = useState(null);
  const [batches, setBatches] = useState([]);
  const [batchForm, setBatchForm] = useState({
    batchNumber: '',
    quantity: 50,
    manufacturingDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    purchasePrice: 0,
    warehouseLocation: 'Main Warehouse',
  });

  const [labelProduct, setLabelProduct] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('sku,name,category,unit_cost,selling_price,lead_time_days,shelf_life_days,avg_daily_demand\n');

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('search', search);
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);

      const [prodRes, supRes] = await Promise.all([
        api.get(`/products?${qs.toString()}`),
        api.get('/suppliers'),
      ]);
      setProducts(prodRes.products);
      setCategories(prodRes.categories);
      setSuppliers(supRes.suppliers);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [categoryFilter, statusFilter]);

  const openCreate = () => {
    setEditingProduct(null);
    setForm({ ...EMPTY_PRODUCT, supplier: suppliers[0]?._id || '' });
    setProductModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingProduct(p);
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      category: p.category,
      unit: p.unit || 'units',
      supplier: p.supplier?._id || p.supplier || '',
      unitCost: p.unitCost,
      sellingPrice: p.sellingPrice,
      orderingCost: p.orderingCost || 50,
      holdingCostRate: p.holdingCostRate || 0.25,
      leadTimeDays: p.leadTimeDays || 7,
      serviceLevelZ: p.serviceLevelZ || 1.65,
      shelfLifeDays: p.shelfLifeDays || 180,
      avgDailyDemand: p.avgDailyDemand || 5,
    });
    setProductModalOpen(true);
  };

  const saveProduct = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form, supplier: form.supplier || null };
      if (editingProduct) {
        await api.put(`/products/${editingProduct._id}`, payload);
        toast.success(`Updated ${form.name}`);
      } else {
        await api.post('/products', payload);
        toast.success(`Created ${form.name}`);
      }
      setProductModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const deleteProduct = async (p) => {
    if (!window.confirm(`Delete "${p.name}" and all its batches?`)) return;
    try {
      await api.del(`/products/${p._id}`);
      toast.success(`Deleted ${p.name}`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openBatches = async (p) => {
    setBatchModalProduct(p);
    setBatchForm({
      batchNumber: `${p.sku.split('-')[0]}-${String(Date.now()).slice(-4)}`,
      quantity: 50,
      manufacturingDate: new Date().toISOString().slice(0, 10),
      expiryDate: new Date(Date.now() + (p.shelfLifeDays || 30) * 86400000).toISOString().slice(0, 10),
      purchasePrice: p.unitCost,
      warehouseLocation: 'Main Warehouse',
    });
    const res = await api.get(`/batches?product=${p._id}`);
    setBatches(res.batches);
  };

  const addBatch = async (e) => {
    e.preventDefault();
    try {
      await api.post('/batches', { ...batchForm, product: batchModalProduct._id });
      toast.success(`Added batch ${batchForm.batchNumber}`);
      const res = await api.get(`/batches?product=${batchModalProduct._id}`);
      setBatches(res.batches);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleImportCsv = async () => {
    try {
      const res = await api.post('/products/import/csv', { csvText });
      toast.success(`CSV Import complete: ${res.created} created, ${res.updated} updated.`);
      if (res.errors?.length) toast.info(`${res.errors.length} row(s) skipped.`);
      setImportOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCsvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
            <input
              className="input pl-9 py-2"
              placeholder="Search name, SKU, barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadData()}
            />
          </div>
          <select className="input w-auto py-2" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="input w-auto py-2" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Stock Status</option>
            <option value="in_stock">Healthy Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
          <button className="btn-secondary py-2" onClick={loadData}>Search</button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn-secondary py-2"
            onClick={() => api.downloadCsv('/products/export/csv', 'stocksense-inventory.csv').catch((e) => toast.error(e.message))}
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          {canEdit && (
            <>
              <button className="btn-secondary py-2" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" /> Import CSV
              </button>
              <button className="btn-primary py-2" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Add Product
              </button>
            </>
          )}
        </div>
      </div>

      {/* Product Table */}
      {loading ? (
        <LoadingState label="Loading product catalog..." />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No matching products found"
          description="Try clearing your search filters or add a new product to start tracking batches and expiry."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">Product & SKU</th>
                  <th className="py-3 px-3">Category / Supplier</th>
                  <th className="py-3 px-3">Usable vs ROP</th>
                  <th className="py-3 px-3">Price / Cost</th>
                  <th className="py-3 px-3">Nearest Expiry</th>
                  <th className="py-3 px-3">EOQ</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const expTone = expiryBadgeTone(p.nearestExpiryStatus);
                  return (
                    <tr key={p._id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{p.name}</span>
                          {p.isSample && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                              Sample
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-500 mt-0.5">
                          {p.sku} · {p.batchCount} batch{p.batchCount === 1 ? '' : 'es'}
                        </p>
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="text-xs font-semibold text-slate-800">{p.category}</p>
                        <p className="text-xs text-slate-500">{p.supplier?.name || 'Unassigned'}</p>
                      </td>
                      <td className="py-3.5 px-3 w-40">
                        <StockBar usable={p.usableStock} reorderPoint={p.reorderPoint} />
                        {p.expiredStock > 0 && (
                          <p className="text-[10px] font-semibold text-red-600 mt-0.5">
                            {p.expiredStock} expired (blocked)
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-semibold text-slate-900">{formatCurrency(p.sellingPrice)}</p>
                        <p className="text-xs text-slate-500">Cost: {formatCurrency(p.unitCost)}</p>
                      </td>
                      <td className="py-3.5 px-3">
                        {p.nearestExpiryDate ? (
                          <div>
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${expTone.bg}`}>
                              {p.nearestExpiryDays <= 0 ? `Expired (${p.nearestExpiryDays}d)` : `${p.nearestExpiryDays}d left`}
                            </span>
                            <p className="text-[10px] text-slate-400 mt-0.5">{formatDate(p.nearestExpiryDate)}</p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No stock</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-semibold text-navy-900">{p.eoq} {p.unit}</p>
                        <p className="text-[11px] text-slate-500">LT {p.leadTimeDays}d</p>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openBatches(p)}
                            title="Manage Batches"
                            className="rounded-lg p-2 text-slate-600 hover:bg-navy-50 hover:text-navy-900"
                          >
                            <Layers className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setLabelProduct(p)}
                            title="Barcode & QR Label"
                            className="rounded-lg p-2 text-slate-600 hover:bg-navy-50 hover:text-navy-900"
                          >
                            <QrCode className="h-4 w-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                onClick={() => openEdit(p)}
                                title="Edit Product"
                                className="rounded-lg p-2 text-slate-600 hover:bg-navy-50 hover:text-navy-900"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => deleteProduct(p)}
                                title="Delete Product"
                                className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? `Edit Product — ${editingProduct.sku}` : 'Add New Product'}
        subtitle="Configure costs, lead time, service level, and shelf life for automated EOQ/ROP calculation."
      >
        <form onSubmit={saveProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Product Name *</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div>
              <label className="label">SKU *</label>
              <input className="input font-mono uppercase" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
            </div>
            <div>
              <label className="label">Category *</label>
              <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required />
            </div>
            <div>
              <label className="label">Supplier</label>
              <select className="input" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })}>
                <option value="">— Unassigned —</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.leadTimeDays}d LT)</option>)}
              </select>
            </div>
            <div>
              <label className="label">Unit Cost ($)</label>
              <input type="number" step="0.01" className="input" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} required />
            </div>
            <div>
              <label className="label">Selling Price ($)</label>
              <input type="number" step="0.01" className="input" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} required />
            </div>
            <div>
              <label className="label">Lead Time (Days)</label>
              <input type="number" className="input" value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} required />
            </div>
            <div>
              <label className="label">Shelf Life (Days)</label>
              <input type="number" className="input" value={form.shelfLifeDays} onChange={(e) => setForm({ ...form, shelfLifeDays: e.target.value })} required />
            </div>
            <div>
              <label className="label">Ordering Cost per PO ($)</label>
              <input type="number" step="0.1" className="input" value={form.orderingCost} onChange={(e) => setForm({ ...form, orderingCost: e.target.value })} />
            </div>
            <div>
              <label className="label">Holding Cost Rate (0.01–1.0)</label>
              <input type="number" step="0.01" className="input" value={form.holdingCostRate} onChange={(e) => setForm({ ...form, holdingCostRate: e.target.value })} />
            </div>
            <div>
              <label className="label">Expected Daily Demand</label>
              <input type="number" step="0.1" className="input" value={form.avgDailyDemand} onChange={(e) => setForm({ ...form, avgDailyDemand: e.target.value })} />
            </div>
            <div>
              <label className="label">Service Level Z-Score (1.65 = 95%)</label>
              <input type="number" step="0.01" className="input" value={form.serviceLevelZ} onChange={(e) => setForm({ ...form, serviceLevelZ: e.target.value })} />
            </div>
            <div>
              <label className="label">Barcode</label>
              <input className="input font-mono" placeholder="Auto-generated if blank" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
            </div>
            <div>
              <label className="label">Unit Label</label>
              <input className="input" placeholder="units / bottles / boxes" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" className="btn-secondary" onClick={() => setProductModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary">{editingProduct ? 'Save Changes' : 'Create Product'}</button>
          </div>
        </form>
      </Modal>

      {/* Batch Management Modal */}
      <Modal
        open={Boolean(batchModalProduct)}
        onClose={() => setBatchModalProduct(null)}
        title={`Batches — ${batchModalProduct?.name || ''}`}
        subtitle="Sorted in FEFO order (earliest expiry first). Expired batches are strictly blocked from issuance."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          {canBatch && (
            <form onSubmit={addBatch} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-navy-900">Receive New Batch</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="label">Batch #</label>
                  <input className="input py-1.5" value={batchForm.batchNumber} onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Quantity</label>
                  <input type="number" className="input py-1.5" value={batchForm.quantity} onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Unit Cost ($)</label>
                  <input type="number" step="0.01" className="input py-1.5" value={batchForm.purchasePrice} onChange={(e) => setBatchForm({ ...batchForm, purchasePrice: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Mfg Date</label>
                  <input type="date" className="input py-1.5" value={batchForm.manufacturingDate} onChange={(e) => setBatchForm({ ...batchForm, manufacturingDate: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Expiry Date</label>
                  <input type="date" className="input py-1.5" value={batchForm.expiryDate} onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })} required />
                </div>
                <div>
                  <label className="label">Location</label>
                  <input className="input py-1.5" value={batchForm.warehouseLocation} onChange={(e) => setBatchForm({ ...batchForm, warehouseLocation: e.target.value })} />
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary py-1.5 text-xs"><Plus className="h-3.5 w-3.5" /> Add Batch Stock</button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Batch #</th>
                  <th className="py-2 px-2">Qty</th>
                  <th className="py-2 px-2">Mfg → Expiry</th>
                  <th className="py-2 px-2">Location</th>
                  <th className="py-2 pl-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => {
                  const tone = expiryBadgeTone(b.expiryInfo?.status);
                  return (
                    <tr key={b._id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{b.batchNumber}</td>
                      <td className="py-2.5 px-2 font-semibold">{b.quantity} / {b.initialQuantity}</td>
                      <td className="py-2.5 px-2 text-xs text-slate-600">
                        {formatDate(b.manufacturingDate)} → <span className="font-semibold">{formatDate(b.expiryDate)}</span>
                      </td>
                      <td className="py-2.5 px-2 text-xs text-slate-500">{b.warehouseLocation}</td>
                      <td className="py-2.5 pl-2 text-right">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone.bg}`}>
                          {b.quantity === 0 ? 'Depleted' : b.expiryInfo?.daysToExpiry <= 0 ? 'Expired (Blocked)' : `${b.expiryInfo?.daysToExpiry}d`}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>

      {/* CSV Import Modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import Products via CSV" subtitle="Upload a CSV file or paste rows below. Matching SKUs will be updated.">
        <div className="space-y-4">
          <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="block w-full text-xs text-slate-600" />
          <textarea
            className="input font-mono text-xs h-44"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setImportOpen(false)}>Cancel</button>
            <button className="btn-primary" onClick={handleImportCsv}>Run Import</button>
          </div>
        </div>
      </Modal>

      <BarcodeModal open={Boolean(labelProduct)} onClose={() => setLabelProduct(null)} product={labelProduct} />
    </div>
  );
}
