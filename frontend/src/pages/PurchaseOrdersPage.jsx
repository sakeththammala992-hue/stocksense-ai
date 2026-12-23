import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, Truck, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatDate, canEditInventory, canRecordMovement } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Modal } from '../components/Modal';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';

export function PurchaseOrdersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = canEditInventory(user?.role);
  const canReceive = canRecordMovement(user?.role);

  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ supplier: '', product: '', quantity: 100, notes: '' });

  const load = async () => {
    setLoading(true);
    try {
      const [poRes, supRes, prodRes] = await Promise.all([
        api.get(`/purchase-orders?status=${statusFilter}`),
        api.get('/suppliers'),
        api.get('/products'),
      ]);
      setOrders(poRes.purchaseOrders);
      setSuppliers(supRes.suppliers);
      setProducts(prodRes.products);
      if (!form.supplier && supRes.suppliers[0]) {
        setForm((f) => ({ ...f, supplier: supRes.suppliers[0]._id, product: prodRes.products[0]?._id || '' }));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const createPo = async (e) => {
    e.preventDefault();
    try {
      const prod = products.find((p) => p._id === form.product);
      await api.post('/purchase-orders', {
        supplier: form.supplier,
        items: [{ product: form.product, quantity: Number(form.quantity), unitCost: prod?.unitCost || 0 }],
        notes: form.notes,
        status: 'pending',
      });
      toast.success('Purchase Order created.');
      setCreateOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const updateStatus = async (id, status) => {
    try {
      await api.patch(`/purchase-orders/${id}/status`, { status });
      toast.success(`PO marked as ${status}.`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const receivePo = async (po) => {
    if (!window.confirm(`Receive ${po.poNumber}? New stock batches will be created automatically.`)) return;
    try {
      const res = await api.post(`/purchase-orders/${po._id}/receive`);
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toneFor = (s) => (s === 'received' ? 'emerald' : s === 'ordered' ? 'sky' : s === 'pending' ? 'amber' : s === 'cancelled' ? 'red' : 'slate');

  if (loading) return <LoadingState label="Loading purchase orders..." />;

  return (
    <div className="space-y-5">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {['all', 'pending', 'ordered', 'received', 'cancelled'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize border transition ${
                statusFilter === st ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        {canEdit && (
          <button className="btn-primary py-2" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Purchase Order
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-4">PO Number</th>
                <th className="py-3 px-3">Supplier</th>
                <th className="py-3 px-3">Items</th>
                <th className="py-3 px-3">Total Amount</th>
                <th className="py-3 px-3">ETA / Received</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((po) => (
                <tr key={po._id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4">
                    <p className="font-mono font-bold text-navy-900">{po.poNumber}</p>
                    <p className="text-[10px] text-slate-500">
                      {po.autoGenerated ? 'Auto-Engine' : po.createdBy} {po.isSample && '· Sample'}
                    </p>
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-semibold text-slate-900">{po.supplier?.name || 'Supplier'}</p>
                    <p className="text-xs font-mono text-slate-500">{po.supplier?.code}</p>
                  </td>
                  <td className="py-3.5 px-3">
                    {(po.items || []).map((it, idx) => (
                      <p key={idx} className="text-xs text-slate-700">
                        <b>{it.quantity}×</b> {it.productName || it.sku}
                      </p>
                    ))}
                  </td>
                  <td className="py-3.5 px-3 font-bold text-slate-900">{formatCurrency(po.totalAmount)}</td>
                  <td className="py-3.5 px-3 text-xs text-slate-600">
                    {po.status === 'received' ? `Received ${formatDate(po.receivedDate)}` : `ETA ${formatDate(po.expectedDeliveryDate)}`}
                  </td>
                  <td className="py-3.5 px-3">
                    <Badge tone={toneFor(po.status)}>{po.status.toUpperCase()}</Badge>
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                    {po.status === 'pending' && canEdit && (
                      <button onClick={() => updateStatus(po._id, 'ordered')} className="btn-secondary py-1.5 px-2.5 text-xs">
                        <Truck className="h-3.5 w-3.5" /> Mark Ordered
                      </button>
                    )}
                    {['pending', 'ordered'].includes(po.status) && canReceive && (
                      <button onClick={() => receivePo(po)} className="btn-primary py-1.5 px-2.5 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Receive Stock
                      </button>
                    )}
                    {['pending', 'draft'].includes(po.status) && canEdit && (
                      <button onClick={() => updateStatus(po._id, 'cancelled')} className="rounded-lg p-1.5 text-red-500 hover:bg-red-50" title="Cancel PO">
                        <XCircle className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Purchase Order">
        <form onSubmit={createPo} className="space-y-4">
          <div>
            <label className="label">Supplier</label>
            <select className="input" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} required>
              {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name} (LT {s.leadTimeDays}d)</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="label">Product</label>
              <select className="input" value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} required>
                {products.map((p) => <option key={p._id} value={p._id}>{p.name} (${p.unitCost}/unit)</option>)}
              </select>
            </div>
            <div>
              <label className="label">Quantity</label>
              <input type="number" min="1" className="input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input h-20" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Delivery instructions or reference..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Create Purchase Order</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
