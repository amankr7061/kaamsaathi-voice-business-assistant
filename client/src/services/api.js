const BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export class ApiError extends Error {
  constructor(message, { status, code, fields } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(data?.error?.message || `Request failed (${response.status})`, {
      status: response.status,
      code: data?.error?.code,
      fields: data?.error?.fields,
    });
  }

  return data;
}

export const api = {
  health: () => request('/health'),

  dashboard: (range = 'today') => request(`/dashboard?range=${encodeURIComponent(range)}`),

  customers: (query = '') =>
    request(`/customers${query ? `?q=${encodeURIComponent(query)}` : ''}`),
  createCustomer: (body) => request('/customers', { method: 'POST', body }),
  ledger: (id) => request(`/customers/${id}/ledger`),

  creditSale: (body) => request('/ledger/credit-sale', { method: 'POST', body }),
  payment: (body) => request('/ledger/payment', { method: 'POST', body }),

  products: (query = '', lowStockOnly = false) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (lowStockOnly) params.set('lowStock', 'true');
    const queryString = params.toString();
    return request(`/products${queryString ? `?${queryString}` : ''}`);
  },
  createProduct: (body) => request('/products', { method: 'POST', body }),
  updateProduct: (id, body) => request(`/products/${id}`, { method: 'PATCH', body }),
  stockMovement: (body) => request('/stock-movements', { method: 'POST', body }),
  stockHistory: (id) => request(`/products/${id}/movements`),

  recordSale: (body) => request('/transactions/sales', { method: 'POST', body }),
  recordExpense: (body) => request('/transactions/expenses', { method: 'POST', body }),
  transactions: ({ from, to, type } = {}) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (type) params.set('type', type);
    const queryString = params.toString();
    return request(`/transactions${queryString ? `?${queryString}` : ''}`);
  },
  reverse: (id) => request(`/transactions/${id}/reverse`, { method: 'POST' }),

  reminders: (includeCompleted = false) =>
    request(`/reminders${includeCompleted ? '?includeCompleted=true' : ''}`),
  createReminder: (body) => request('/reminders', { method: 'POST', body }),
  updateReminder: (id, body) => request(`/reminders/${id}`, { method: 'PATCH', body }),
  deleteReminder: (id) => request(`/reminders/${id}`, { method: 'DELETE' }),
};
