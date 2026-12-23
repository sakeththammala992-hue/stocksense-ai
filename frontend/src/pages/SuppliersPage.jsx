import React, { useEffect, useState } from 'react';
import { Plus, Edit3, Trash2, Mail, Phone, Star, Truck } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../lib/api';
import { formatCurrency, canEditInventory } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Modal } from '../components/Modal';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';

const EMPTY = {
  name: '',
  code: '',
  contactPerson: '',
  email: '',
  phone: '',
  address: '',
  leadTimeDays: 7,
  onTimeRate: 92,
  rating: 4.5,
  paymentTerms: 'Net 30',
  priceIndex: 1.0,
  notes: '',
};

export function SuppliersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = canEditInventory(user?.role);

  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);

  const load = () => {
    setLoading(true);
    api
      .get('/suppliers')
      .then((res) => setSuppliers(res.suppliers))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setModalOpen(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({
      name: s.name,
      code: s.code,
      contactPerson: s.contactPerson || '',
      email: s.email || '',
      phone: s.phone || '',
      address: s.address || '',
      leadTimeDays: s.leadTimeDays,
      onTimeRate: s.onTimeRate,
      rating: s.rating,
      paymentTerms: s.paymentTerms || 'Net 30',
      priceIndex: s.priceIndex || 1.0,
      notes: s.notes || '',
    });
    setModalOpen(true);
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/suppliers/${editing._id}`, form);
        toast.success(`Updated ${form.name}`);
      } else {
        await api.post('/suppliers', form);
        toast.success(`Created ${form.name}`);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const remove = async (s) => {
    if (!window.confirm(`Delete supplier "${s.name}"?`)) return;
    try {
      await api.del(`/suppliers/${s._id}`);
      toast.success('Supplier deleted');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <LoadingState label="Loading supplier network..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Supplier Performance & Directory</h2>
          <p className="text-xs text-slate-500">Compare delivery lead times, on-time reliability, and total PO spend.</p>
        </div>
        {canEdit && (
          <button className="btn-primary py-2" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Supplier
          </button>
        )}
      </div>

      {/* Performance Comparison Chart */}
      <div className="card p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">On-Time Delivery Rate (%) vs Lead Time (Days)</h3>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={suppliers}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="onTimeRate" name="On-Time Rate (%)" fill="#10b981" radius={[6, 6, 0, 0]} />
              <Bar dataKey="leadTimeDays" name="Lead Time (Days)" fill="#1f386c" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Supplier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {suppliers.map((s) => (
          <div key={s._id} className="card p-5 flex flex-col justify-between gap-4 hover:border-navy-200 transition">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-navy-50 text-navy-800 flex items-center justify-center">
                    <Truck className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">{s.name}</h4>
                    <p className="text-xs font-mono text-slate-500">{s.code} · {s.paymentTerms}</p>
                  </div>
                </div>
                <Badge tone={s.onTimeRate >= 92 ? 'emerald' : s.onTimeRate >= 85 ? 'amber' : 'red'}>
                  <Star className="h-3 w-3" /> {s.rating}
                </Badge>
              </div>

              <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                <p className="font-medium text-slate-800">Contact: {s.contactPerson || '—'}</p>
                <p className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-slate-400" /> {s.email || '—'}</p>
                <p className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-slate-400" /> {s.phone || '—'}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-4">
                <div className="rounded-xl bg-slate-50 p-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">Lead Time</p>
                  <p className="text-sm font-bold text-slate-900">{s.leadTimeDays}d</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">On-Time</p>
                  <p className="text-sm font-bold text-emerald-700">{s.onTimeRate}%</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2 text-center">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">Price Idx</p>
                  <p className="text-sm font-bold text-navy-900">{Number(s.priceIndex || 1).toFixed(2)}x</p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <span className="text-slate-500">
                <b>{s.productCount}</b> SKUs · <b>{s.totalOrders}</b> POs · <b>{formatCurrency(s.totalSpend)}</b>
              </span>
              {canEdit && (
                <div className="flex items-center gap-1">
                  <button onClick={() => openEdit(s)} className="rounded-lg p-1.5 hover:bg-navy-50 text-slate-600"><Edit3 className="h-4 w-4" /></button>
                  {user?.role === 'admin' && (
                    <button onClick={() => remove(s)} className="rounded-lg p-1.5 hover:bg-red-50 text-red-500"><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Supplier'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="label">Supplier Name *</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><label className="label">Code *</label><input className="input font-mono uppercase" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></div>
            <div><label className="label">Contact Person</label><input className="input" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></div>
            <div><label className="label">Email</label><input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className="label">Phone</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="label">Lead Time (Days) *</label><input type="number" className="input" value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} required /></div>
            <div><label className="label">On-Time Rate (%)</label><input type="number" min="0" max="100" className="input" value={form.onTimeRate} onChange={(e) => setForm({ ...form, onTimeRate: e.target.value })} /></div>
            <div><label className="label">Price Index (1.0 = avg)</label><input type="number" step="0.01" className="input" value={form.priceIndex} onChange={(e) => setForm({ ...form, priceIndex: e.target.value })} /></div>
            <div><label className="label">Rating (0–5)</label><input type="number" step="0.1" min="0" max="5" className="input" value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} /></div>
            <div><label className="label">Payment Terms</label><input className="input" value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} /></div>
          </div>
          <div><label className="label">Notes</label><textarea className="input h-20" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn-primary">{editing ? 'Save Changes' : 'Create Supplier'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
