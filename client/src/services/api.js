const BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

async function handleResponse(res) {
  if (!res.ok) {
    const text = await res.text();
    let msg = text || `Error HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text);
      msg = parsed.error || parsed.message || msg;
    } catch {
      // mantener texto plano
    }
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) return null;
  return res.json();
}

export const api = {
  async get(endpoint) {
    const res = await fetch(`${BASE_URL}${endpoint}`);
    return handleResponse(res);
  },
  async post(endpoint, body) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },
  async put(endpoint, body) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },
  async patch(endpoint, body) {
    const hasBody = body !== undefined;
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'PATCH',
      ...(hasBody ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    return handleResponse(res);
  },
  async delete(endpoint) {
    const res = await fetch(`${BASE_URL}${endpoint}`, { method: 'DELETE' });
    return handleResponse(res);
  },
};
