// Browser-side helper for the JSON API. fetch() does not add basePath, so it is added here.
import { BASE_PATH, CSRF_HEADER, CSRF_VALUE } from './constants';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// body: an object is sent as JSON, a file as it is.
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (method !== 'GET') headers[CSRF_HEADER] = CSRF_VALUE;
  const file = body instanceof Blob;
  if (body !== undefined) headers['content-type'] = file ? body.type : 'application/json';
  const res = await fetch(`${BASE_PATH}${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body: body === undefined || file ? body : JSON.stringify(body),
  });
  if (res.status === 204) return null as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // not JSON
  }
  const d = data as { error?: string; login?: string | null } | null;
  if (res.status === 401 && d?.login) {
    const here = window.location.pathname.slice(BASE_PATH.length) + window.location.search;
    // /auth/login is a route handler that redirects to authentik, not a page: a full navigation is correct.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `${d.login}?return_to=${encodeURIComponent(here || '/')}`;
    throw new ApiError(401, 'Redirecting to sign-in…');
  }
  if (!res.ok) throw new ApiError(res.status, d?.error || `HTTP ${res.status}`);
  return data as T;
}
