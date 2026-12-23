import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, canEditInventory, canRecordMovement } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { Badge } from '../components/Badge';
import { LoadingState, EmptyState } from '../components/LoadingState';

export function AlertsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canAck = canRecordMovement(user?.role);
  const canAckAll = canEditInventory(user?.role);

  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [severity, setSeverity] = useState('all');
  const [showAck, setShowAck] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .get(`/alerts?severity=${severity}&includeAcknowledged=${showAck}`)
      .then((res) => setAlerts(res.alerts))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [severity, showAck]);

  const acknowledge = async (id) => {
    try {
      await api.patch(`/alerts/${id}/acknowledge`);
      toast.success('Alert acknowledged.');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const acknowledgeAll = async () => {
    try {
      const res = await api.post('/alerts/acknowledge-all');
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {['all', 'critical', 'warning', 'info'].map((sev) => (
            <button
              key={sev}
              onClick={() => setSeverity(sev)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize border transition ${
                severity === sev ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {sev}
            </button>
          ))}
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 ml-2 cursor-pointer">
            <input type="checkbox" checked={showAck} onChange={(e) => setShowAck(e.target.checked)} />
            Show Acknowledged
          </label>
        </div>
        {canAckAll && alerts.some((a) => !a.acknowledged) && (
          <button className="btn-secondary py-2 text-xs" onClick={acknowledgeAll}>
            <CheckCheck className="h-4 w-4" /> Acknowledge All
          </button>
        )}
      </div>

      {loading ? (
        <LoadingState label="Loading system alerts..." />
      ) : alerts.length === 0 ? (
        <EmptyState icon={Bell} title="No active alerts" description="All inventory levels and batch expiry checks look healthy." />
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => (
            <div
              key={a._id}
              className={`card p-4 flex flex-wrap items-start justify-between gap-4 border-l-4 ${
                a.acknowledged
                  ? 'border-l-slate-300 opacity-65'
                  : a.severity === 'critical'
                  ? 'border-l-red-600'
                  : 'border-l-amber-500'
              }`}
            >
              <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                <AlertTriangle
                  className={`h-5 w-5 shrink-0 mt-0.5 ${
                    a.acknowledged ? 'text-slate-400' : a.severity === 'critical' ? 'text-red-600' : 'text-amber-500'
                  }`}
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-slate-900 text-sm">{a.title}</h4>
                    <Badge tone={a.severity === 'critical' ? 'red' : 'amber'}>{a.severity.toUpperCase()}</Badge>
                    <Badge tone="slate">{a.type.replace('_', ' ')}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{a.message}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {formatDate(a.createdAt)} {a.acknowledged && `· Acknowledged by ${a.acknowledgedBy}`}
                  </p>
                </div>
              </div>
              {!a.acknowledged && canAck && (
                <button onClick={() => acknowledge(a._id)} className="btn-secondary py-1.5 px-3 text-xs">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledge
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
