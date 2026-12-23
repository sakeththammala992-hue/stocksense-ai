import React, { useEffect, useState } from 'react';
import { Plus, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatDate, canRecordMovement } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Modal } from '../components/Modal';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';

export function MovementsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canRecord = canRecordMovement(user?.role);

  const [movements, setMovements] = useState([]);
  const [summary, setSummary] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [tab, setTab] = useState('log');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    productId: '',
    type: 'sale',
    quantity: 10,
    reference: '',
    notes: '',
    expiryDate: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
  });

  const load = async () => {
    setLoading(true);
    try {
      const [mvRes, prodRes] = await Promise.all([
        api.get(`/movements?type=${typeFilter}&limit=120`),
        api.get('/products'),
      ]);
      setMovements(mvRes.movements);
      setSummary(mvRes.productSummary);
      setProducts(prodRes.products);
      if (!form.productId && prodRes.products[0]) setForm((f) => ({ ...f, productId: prodRes.products[0]._id }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [typeFilter]);

  const recordMovement = async (e) => {
    e.preventDefault();
    try {
      await api.post('/movements', { ...form, quantity: Number(form.quantity) });
      toast.success(`Recorded ${form.type.replace('_', ' ')} transaction.`);
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const typeTone = (t) =>
    t === 'purchase' || t === 'return'
      ? 'emerald'
      : t === 'sale'
      ? 'navy'
      : t === 'damage' || t === 'expired_writeoff'
      ? 'red'
      : 'amber';

  if (loading) return <LoadingState label="Loading stock movement ledger..." />;

  return (
    <div className="space-y-5">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setTab('log')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold border ${tab === 'log' ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-slate-600 border-slate-200'}`}
          >
            Transaction History
          </button>
          <button
            onClick={() => setTab('summary')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold border ${tab === 'summary' ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-slate-600 border-slate-200'}`}
          >
            Product-Wise Report
          </button>
          <select className="input w-auto py-2 text-xs" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All Types</option>
            <option value="purchase">Purchases</option>
            <option value="sale">Sales (FEFO)</option>
            <option value="return">Returns</option>
            <option value="damage">Damaged</option>
            <option value="expired_writeoff">Expired Write-Offs</option>
          </select>
        </div>

        {canRecord && (
          <button className="btn-primary py-2" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" /> Record Movement
          </button>
        )}
      </div>

      {tab === 'log' ? (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">Product / Batch</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3 text-right">Qty</th>
                  <th className="py-3 px-3 text-right">Value</th>
                  <th className="py-3 px-3">Reference / User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m._id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">{formatDate(m.movementDate)}</td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900">{m.product?.name || 'Product'}</p>
                      <p className="text-[11px] font-mono text-slate-500">{m.batchNumber || m.product?.sku}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge tone={typeTone(m.type)}>{m.type.replace('_', ' ')}</Badge>
                    </td>
                    <td className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${m.quantity >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      <span className="inline-flex items-center gap-0.5">
                        {m.quantity >= 0 ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                        {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-medium text-slate-800">{formatCurrency(m.totalValue)}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-500">
                      <p className="font-mono text-slate-700">{m.reference || '—'}</p>
                      <p>{m.performedBy}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3 text-right">Purchased</th>
                  <th className="py-3 px-3 text-right">Sold</th>
                  <th className="py-3 px-3 text-right">Returns</th>
                  <th className="py-3 px-3 text-right">Damage / Expired</th>
                  <th className="py-3 px-4 text-right">Net Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.map((s) => (
                  <tr key={s.productId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{s.productName}</p>
                      <p className="text-xs font-mono text-slate-500">{s.sku}</p>
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-700 font-semibold">+{s.purchased}</td>
                    <td className="py-3 px-3 text-right text-navy-900 font-semibold">{s.sold}</td>
                    <td className="py-3 px-3 text-right text-sky-700">{s.returned}</td>
                    <td className="py-3 px-3 text-right text-red-600">{s.damagedOrExpired}</td>
                    <td className="py-3 px-4 text-right font-bold">{s.netChange}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Stock Movement" subtitle="Sales & damage deductions automatically execute FEFO batch selection and block expired batches.">
        <form onSubmit={recordMovement} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="label">Product</label>
              <select className="input" value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })} required>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>{p.name} ({p.usableStock} usable)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Movement Type</label>
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="sale">Sale / Issue (FEFO)</option>
                <option value="purchase">Purchase / Stock In</option>
                <option value="return">Customer Return (In)</option>
                <option value="damage">Damaged Stock (Out)</option>
                <option value="expired_writeoff">Expired Write-Off</option>
              </select>
            </div>
            <div>
              <label className="label">Quantity</label>
              <input type="number" min="1" className="input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
            </div>
            {['purchase', 'return'].includes(form.type) && (
              <div>
                <label className="label">Batch Expiry Date</label>
                <input type="date" className="input" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
              </div>
            )}
            <div>
              <label className="label">Reference #</label>
              <input className="input" placeholder="INV-1042 / GRN-88" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input h-20" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary">Submit Transaction</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
