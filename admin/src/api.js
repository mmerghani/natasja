let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

export class ApiError extends Error {
  constructor(message, status = 0, code = 'request_failed', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function parseBody(res) {
  const type = res.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    return res.json().catch(() => null);
  }
  const text = await res.text().catch(() => '');
  return text || null;
}

function errorFrom(res, payload) {
  const err = payload && typeof payload === 'object' ? payload.error : null;
  const message =
    (err && err.message) ||
    (typeof payload === 'string' && payload) ||
    `Request failed (${res.status}).`;
  return new ApiError(message, res.status, err?.code || 'request_failed', err?.details || null);
}

export async function request(path, { method = 'GET', body, silent401 = false } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = { Accept: 'application/json' };
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'network_error');
  }

  if (res.status === 401 && !silent401) {
    unauthorizedHandler?.();
  }
  if (res.status === 204) return null;

  const payload = await parseBody(res);
  if (!res.ok) throw errorFrom(res, payload);
  return payload;
}

/* ---------- auth ---------- */

export async function getMe() {
  let res;
  try {
    res = await fetch('/api/admin/me', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'network_error');
  }
  if (res.status === 401) return null;
  const payload = await parseBody(res);
  if (!res.ok) throw errorFrom(res, payload);
  return payload;
}

export function requestCode(email) {
  return request('/api/admin/auth/request-code', {
    method: 'POST',
    body: { email },
    silent401: true,
  });
}

export function verifyCode(email, code) {
  return request('/api/admin/auth/verify', {
    method: 'POST',
    body: { email, code },
    silent401: true,
  });
}

export function logoutRequest() {
  return request('/api/admin/auth/logout', { method: 'POST', silent401: true });
}

/* ---------- helpers ---------- */

function cleanFilter(filter = {}) {
  const out = {};
  Object.entries(filter || {}).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) out[key] = value;
  });
  return out;
}

function listParams({ pagination = { page: 1, perPage: 25 }, sort, filter = {} } = {}) {
  const page = Math.max(1, Number(pagination.page) || 1);
  const perPage = Math.max(1, Number(pagination.perPage) || 25);
  const start = (page - 1) * perPage;
  const params = new URLSearchParams();
  params.set('range', JSON.stringify([start, start + perPage - 1]));
  if (sort && sort.field) params.set('sort', JSON.stringify([sort.field, sort.order || 'ASC']));
  params.set('filter', JSON.stringify(cleanFilter(filter)));
  return params;
}

export async function fetchList(resource, options = {}) {
  const params = listParams(options);
  let res;
  try {
    res = await fetch(`/api/admin/${resource}?${params.toString()}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'network_error');
  }
  if (res.status === 401) unauthorizedHandler?.();
  const payload = await parseBody(res);
  if (!res.ok) throw errorFrom(res, payload);
  const data = Array.isArray(payload) ? payload : [];
  const headerTotal = res.headers.get('X-Total-Count');
  const total = headerTotal !== null && headerTotal !== '' ? Number(headerTotal) : data.length;
  return { data, total: Number.isFinite(total) ? total : data.length };
}

export function exportUrl(kind, { filter = {}, sort } = {}) {
  const params = new URLSearchParams();
  const cleaned = cleanFilter(filter);
  if (Object.keys(cleaned).length) params.set('filter', JSON.stringify(cleaned));
  if (sort && sort.field) params.set('sort', JSON.stringify([sort.field, sort.order || 'ASC']));
  const query = params.toString();
  return `/api/admin/export/${kind}.csv${query ? `?${query}` : ''}`;
}

export function uploadImage(file) {
  const form = new FormData();
  form.append('file', file, file.name || 'product.webp');
  return request('/api/admin/images', { method: 'POST', body: form });
}

export function deleteProduct(id) {
  return request(`/api/admin/products/${id}`, { method: 'DELETE' });
}

export function orderAction(id, action) {
  return request(`/api/admin/orders/${id}/actions`, { method: 'POST', body: { action } });
}

export function getAnalytics(range = 30) {
  return request(`/api/admin/analytics?range=${encodeURIComponent(range)}`);
}

export function getSettings() {
  return request('/api/admin/settings');
}

export function saveSettings(data) {
  return request('/api/admin/settings', { method: 'PUT', body: data });
}

/* ---------- React-Admin data provider (simple REST style) ---------- */

export function createDataProvider() {
  return {
    getList: async (resource, params) => {
      const { data, total } = await fetchList(resource, params);
      return { data, total };
    },
    getOne: async (resource, params) => {
      const data = await request(`/api/admin/${resource}/${params.id}`);
      return { data };
    },
    getMany: async (resource, params) => {
      const results = await Promise.all(
        (params.ids || []).map((id) => request(`/api/admin/${resource}/${id}`).catch(() => null))
      );
      return { data: results.filter(Boolean) };
    },
    getManyReference: async (resource, params) => {
      const { data, total } = await fetchList(resource, {
        pagination: params.pagination,
        sort: params.sort,
        filter: { ...params.filter, [params.target]: params.id },
      });
      return { data, total };
    },
    create: async (resource, params) => {
      const data = await request(`/api/admin/${resource}`, { method: 'POST', body: params.data });
      return { data };
    },
    update: async (resource, params) => {
      if (resource === 'settings') {
        const data = await saveSettings(params.data);
        return { data };
      }
      const data = await request(`/api/admin/${resource}/${params.id}`, {
        method: 'PUT',
        body: params.data,
      });
      return { data };
    },
    updateMany: async (resource, params) => {
      await Promise.all(
        (params.ids || []).map((id) =>
          request(`/api/admin/${resource}/${id}`, {
            method: 'PUT',
            body: { ...params.data, id },
          })
        )
      );
      return { data: params.ids };
    },
    delete: async (resource, params) => {
      const data = await request(`/api/admin/${resource}/${params.id}`, { method: 'DELETE' });
      return { data: { id: params.id, ...(data || {}) } };
    },
    deleteMany: async (resource, params) => {
      await Promise.all(
        (params.ids || []).map((id) => request(`/api/admin/${resource}/${id}`, { method: 'DELETE' }))
      );
      return { data: params.ids };
    },
  };
}
