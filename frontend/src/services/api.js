const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function newRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ks-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function request(path, options = {}) {
  const { suppressUnauthorizedHook = false, ...fetchOptions } = options;
  const response = await fetch(`${BASE_URL}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(fetchOptions.headers || {}),
    },
    ...fetchOptions,
    body: fetchOptions.body !== undefined ? JSON.stringify(fetchOptions.body) : undefined,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !suppressUnauthorizedHook && unauthorizedHandler) {
      unauthorizedHandler();
    }
    const err = new Error(payload?.error?.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = payload?.error?.code;
    err.fields = payload?.error?.fields;
    throw err;
  }
  return payload;
}

export const api = {
  health: () => request('/health'),
  me: () => request('/auth/me', { suppressUnauthorizedHook: true }),
  login: (body) => request('/auth/login', { method: 'POST', body, suppressUnauthorizedHook: true }),
  register: (body) => request('/auth/register', { method: 'POST', body, suppressUnauthorizedHook: true }),
  logout: () => request('/auth/logout', { method: 'POST', suppressUnauthorizedHook: true }),

  dashboard: (range = 'today') => request(`/dashboard?range=${encodeURIComponent(range)}`),

  customers: (q = '') => request(`/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createCustomer: (body) => request('/customers', { method: 'POST', body }),
  updateCustomer: (id, body) => request(`/customers/${id}`, { method: 'PATCH', body }),
  customerLedger: (id) => request(`/customers/${id}/ledger`),

  creditSale: (body) => request('/ledger/credit-sale', { method: 'POST', body }),
  payment: (body) => request('/ledger/payment', { method: 'POST', body }),
  compoundSale: (body) => request('/ledger/compound-sale', { method: 'POST', body }),

  products: (q = '') => request(`/products${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createProduct: (body) => request('/products', { method: 'POST', body }),
  updateProduct: (id, body) => request(`/products/${id}`, { method: 'PATCH', body }),
  stockMovements: (productId = null) =>
    request(`/stock-movements${productId ? `?productId=${encodeURIComponent(productId)}` : ''}`),
  recordStockMovement: (body) => request('/stock-movements', { method: 'POST', body }),

  transactions: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.type) params.set('type', filters.type);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    if (filters.customerId) params.set('customerId', String(filters.customerId));
    if (filters.productId) params.set('productId', String(filters.productId));
    const qs = params.toString();
    return request(`/transactions${qs ? `?${qs}` : ''}`);
  },
  createSale: (body) => request('/transactions/sales', { method: 'POST', body }),
  createExpense: (body) => request('/transactions/expenses', { method: 'POST', body }),
  reverseTransaction: (id, reason) =>
    request(`/transactions/${id}/reverse`, { method: 'POST', body: { reason } }),

  reminders: (includeCompleted = true) =>
    request(`/reminders?includeCompleted=${includeCompleted ? 'true' : 'false'}`),
  createReminder: (body) => request('/reminders', { method: 'POST', body }),
  updateReminder: (id, body) => request(`/reminders/${id}`, { method: 'PATCH', body }),

  settings: () => request('/settings'),
  updateSettings: (body) => request('/settings', { method: 'PATCH', body }),

  detectLanguage: (text, hint = '') =>
    request('/assistant/detect-language', { method: 'POST', body: { text, hint } }),
  interpret: (text) => request('/assistant/interpret', { method: 'POST', body: { text } }),
  agentMessage: (body) => request('/agent/message', { method: 'POST', body }),
  agentCalculate: (body) => request('/agent/calculate', { method: 'POST', body }),
  translate: (body) => request('/translation', { method: 'POST', body }),
};
