import React, { useEffect, useState } from 'react';
import { Save, RotateCcw, Trash2, Shield, Database, Cpu } from 'lucide-react';
import { api } from '../lib/api';
import { roleLabel } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Badge } from '../components/Badge';
import { LoadingState } from '../components/LoadingState';

export function SettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [settings, setSettings] = useState(null);
  const [sysInfo, setSysInfo] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/settings');
      setSettings(res.settings);
      setSysInfo(res.systemInfo);
      if (isAdmin) {
        const uRes = await api.get('/auth/users');
        setUsers(uRes.users);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isAdmin]);

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/settings', settings);
      toast.success('System settings saved.');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const resetSample = async () => {
    if (!window.confirm('Reset and re-seed sample demo data? (Live business records are kept.)')) return;
    try {
      await api.post('/settings/sample-data/reset');
      toast.success('Sample demo dataset refreshed.');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const clearSample = async () => {
    if (!window.confirm('Remove all sample demo records? Only live business data and user accounts will remain.')) return;
    try {
      const res = await api.del('/settings/sample-data');
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const updateUserRole = async (id, role) => {
    try {
      await api.patch(`/auth/users/${id}`, { role });
      toast.success('User role updated.');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading || !settings) return <LoadingState label="Loading settings..." />;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* System Architecture Status */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-navy-50 text-navy-900 flex items-center justify-center">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] uppercase font-bold text-slate-400">Database Engine</p>
            <p className="text-sm font-bold text-slate-900">
              {sysInfo?.dbMode === 'mongo' ? 'MongoDB (Mongoose)' : 'JSON Store (Mongo-ready)'}
            </p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] uppercase font-bold text-slate-400">AI Service</p>
            <p className="text-sm font-bold text-slate-900">
              {sysInfo?.aiService?.online ? 'FastAPI Scikit-learn Online' : 'JS Statistical Fallback'}
            </p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] uppercase font-bold text-slate-400">Data Hygiene</p>
            <p className="text-sm font-bold text-slate-900">
              {sysInfo?.liveProducts} Live · {sysInfo?.sampleProducts} Sample
            </p>
          </div>
        </div>
      </div>

      {/* Global Parameters */}
      <form onSubmit={saveSettings} className="card p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Inventory Engine Defaults</h3>
            <p className="text-xs text-slate-500">Default parameters used across EOQ, Safety Stock, and expiry controls.</p>
          </div>
          {!isAdmin && <Badge tone="amber">Read-Only (Admin required)</Badge>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Organization Name</label>
            <input className="input" disabled={!isAdmin} value={settings.organizationName} onChange={(e) => setSettings({ ...settings, organizationName: e.target.value })} />
          </div>
          <div>
            <label className="label">Currency</label>
            <input className="input" disabled={!isAdmin} value={settings.currency} onChange={(e) => setSettings({ ...settings, currency: e.target.value })} />
          </div>
          <div>
            <label className="label">Default Service Level Z-Score</label>
            <input type="number" step="0.01" className="input" disabled={!isAdmin} value={settings.defaultServiceLevelZ} onChange={(e) => setSettings({ ...settings, defaultServiceLevelZ: e.target.value })} />
          </div>
          <div>
            <label className="label">Default Holding Cost Rate</label>
            <input type="number" step="0.01" className="input" disabled={!isAdmin} value={settings.defaultHoldingCostRate} onChange={(e) => setSettings({ ...settings, defaultHoldingCostRate: e.target.value })} />
          </div>
          <div>
            <label className="label">Default Ordering Cost ($)</label>
            <input type="number" className="input" disabled={!isAdmin} value={settings.defaultOrderingCost} onChange={(e) => setSettings({ ...settings, defaultOrderingCost: e.target.value })} />
          </div>
          <div className="flex items-center gap-3 pt-5">
            <input type="checkbox" id="autoblock" disabled={!isAdmin} checked={Boolean(settings.autoBlockExpired)} onChange={(e) => setSettings({ ...settings, autoBlockExpired: e.target.checked })} />
            <label htmlFor="autoblock" className="text-sm font-medium text-slate-700">Strictly block expired batches during FEFO issue</label>
          </div>
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button type="submit" className="btn-primary"><Save className="h-4 w-4" /> Save Settings</button>
          </div>
        )}
      </form>

      {/* Sample Data Management */}
      {isAdmin && (
        <div className="card p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Sample Demonstration Data Controls</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              All seeded records carry <code className="bg-slate-100 px-1 rounded">isSample: true</code> so live business data is never touched.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary text-xs py-2" onClick={resetSample}>
              <RotateCcw className="h-4 w-4" /> Re-Seed Sample Data
            </button>
            <button className="btn-danger text-xs py-2" onClick={clearSample}>
              <Trash2 className="h-4 w-4" /> Clear Sample Data
            </button>
          </div>
        </div>
      )}

      {/* User & Role Management */}
      {isAdmin && (
        <div className="card overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">User Accounts & Role-Based Access Control</h3>
            <p className="text-xs text-slate-500">Manage permissions across Admin, Inventory Manager, Staff, and Viewer roles.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-4 text-right">Change Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u._id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{u.department}</td>
                    <td className="py-3 px-3"><Badge tone="navy">{roleLabel(u.role)}</Badge></td>
                    <td className="py-3 px-4 text-right">
                      <select
                        className="input w-auto py-1.5 text-xs"
                        value={u.role}
                        onChange={(e) => updateUserRole(u._id, e.target.value)}
                      >
                        <option value="admin">Admin</option>
                        <option value="inventory_manager">Inventory Manager</option>
                        <option value="staff">Staff</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
