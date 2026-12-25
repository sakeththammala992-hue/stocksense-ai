const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getToken() {
  return localStorage.getItem('stocksense_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('stocksense_token', token);
  else localStorage.removeItem('stocksense_token');
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (options.responseType === 'blob' || options.responseType === 'text') {
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(errText || `Request failed (${res.status})`);
    }
    return options.responseType === 'blob' ? res.blob() : res.text();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
      setToken(null);
      window.dispatchEvent(new Event('stocksense:unauthorized'));
    }
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (path, opts) => apiFetch(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) =>
    apiFetch(path, { ...opts, method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: (path, body, opts) =>
    apiFetch(path, { ...opts, method: 'PUT', body: JSON.stringify(body) }),
  patch: (path, body, opts) =>
    apiFetch(path, { ...opts, method: 'PATCH', body: JSON.stringify(body) }),
  del: (path, opts) => apiFetch(path, { ...opts, method: 'DELETE' }),
  downloadCsv: async (path, filename) => {
    const blob = await apiFetch(path, { method: 'GET', responseType: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
