import type { ListSnippetsResponse, SnippetResponse, SortOption } from '../shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await response.json() : undefined;

  if (!response.ok) {
    if (response.status === 401 && !url.startsWith('/api/auth/')) {
      window.dispatchEvent(new CustomEvent('clipharbor:unauthorized'));
    }
    throw new ApiError(data?.error ?? '请求失败，请稍后重试', response.status);
  }
  return data as T;
}

export const api = {
  me: () => request<{ authenticated: boolean }>('/api/auth/me'),
  login: (password: string) =>
    request<{ ok: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  listSnippets: (params: { q: string; page: number; pageSize: number; sort: SortOption }) => {
    const search = new URLSearchParams({
      q: params.q,
      page: String(params.page),
      pageSize: String(params.pageSize),
      sort: params.sort,
    });
    return request<ListSnippetsResponse>(`/api/snippets?${search.toString()}`);
  },
  getSnippet: (id: string) => request<SnippetResponse>(`/api/snippets/${encodeURIComponent(id)}`),
  createSnippet: (payload: { title: string; content: string }) =>
    request<SnippetResponse>('/api/snippets', { method: 'POST', body: JSON.stringify(payload) }),
  updateSnippet: (id: string, payload: { title: string; content: string }) =>
    request<SnippetResponse>(`/api/snippets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSnippet: (id: string) =>
    request<{ ok: boolean }>(`/api/snippets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
