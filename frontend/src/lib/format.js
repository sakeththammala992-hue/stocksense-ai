export function formatCurrency(value, currency = 'USD') {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: num >= 1000 ? 0 : 2,
  }).format(num);
}

export function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(Number(value) || 0);
}

export function formatDate(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function roleLabel(role) {
  const map = {
    admin: 'Admin',
    inventory_manager: 'Inventory Manager',
    staff: 'Staff',
    viewer: 'Viewer',
  };
  return map[role] || role;
}

export function canEditInventory(role) {
  return role === 'admin' || role === 'inventory_manager';
}

export function canRecordMovement(role) {
  return role === 'admin' || role === 'inventory_manager' || role === 'staff';
}

export function expiryBadgeTone(status) {
  switch (status) {
    case 'expired':
      return { bg: 'bg-red-100 text-red-800 border-red-200', label: 'Expired' };
    case 'expiring_7':
      return { bg: 'bg-orange-100 text-orange-800 border-orange-200', label: '≤ 7 Days' };
    case 'expiring_15':
      return { bg: 'bg-amber-100 text-amber-800 border-amber-200', label: '≤ 15 Days' };
    case 'expiring_30':
      return { bg: 'bg-yellow-100 text-yellow-800 border-yellow-200', label: '≤ 30 Days' };
    case 'fresh':
    case 'healthy':
      return { bg: 'bg-emerald-100 text-emerald-800 border-emerald-200', label: 'Healthy' };
    default:
      return { bg: 'bg-slate-100 text-slate-600 border-slate-200', label: 'No Batch' };
  }
}
