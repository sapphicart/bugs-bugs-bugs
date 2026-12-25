import 'server-only';
// Authentication with authentik.
//
// AUTH_MODE=oidc   The app is an OAuth2/OpenID Connect client of authentik
//                  (authorization code flow with PKCE). Sessions are kept in
//                  Postgres; the cookie holds a random token, the database only
//                  its SHA-256 hash. Use this mode when identity matters.
// AUTH_MODE=header The app sits behind authentik's forward-auth proxy (as on
//                  the deployment host) and reads X-Authentik-Username / -Email.
//                  Only safe when every request reaches the app through that proxy.
// AUTH_MODE=dev    Local development only: every request is DEV_USER.

import crypto from 'node:crypto';
import { config } from './config';
import { query } from './db';
import { upsertUser, type User } from './service';
import { BASE_PATH } from './constants';

export const SESSION_COOKIE = 'bt_session';
export const LOGIN_COOKIE = 'bt_login';
export const LOGIN_TTL_SECONDS = 600;

const b64url = (buf: Buffer | Uint8Array) => Buffer.from(buf).toString('base64url');
export const randomToken = () => b64url(crypto.randomBytes(32));
export const sha256hex = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

interface HeaderSource { get(name: string): string | null }
interface CookieSource { get(name: string): { value: string } | undefined }

// Identifies the user of a request. Used by pages (next/headers) and route handlers.
export async function userFrom(headers: HeaderSource, cookies: CookieSource): Promise<User | null> {
  const cfg = config();
  if (cfg.authMode === 'dev') {
    return upsertUser({ username: cfg.devUser, displayName: cfg.devUser });
  }
  if (cfg.authMode === 'header') {
    const username = headers.get(cfg.headerUser);
    if (!username) return null;
    return upsertUser({ username, email: headers.get(cfg.headerEmail), displayName: headers.get(cfg.headerName) });
  }
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const { rows } = await query<User>(
    `SELECT u.id, u.username, u.email, u.display_name
       FROM {schema}.sessions s JOIN {schema}.users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256hex(token)],
  );
  return rows[0] ?? null;
}

// Only local paths, so the sign-in flow cannot redirect to another site.
export function safeReturnTo(v: unknown): string {
  if (typeof v !== 'string' || !v.startsWith('/') || v.startsWith('//') || v.includes('\\')) return '/';
  if (/[\u0000-\u001f]/.test(v)) return '/';
  return v.length > 2000 ? '/' : v;
}

export function loginPath(returnTo?: string): string {
  const q = returnTo ? `?return_to=${encodeURIComponent(safeReturnTo(returnTo))}` : '';
  return `${BASE_PATH}/auth/login${q}`;
}

// ---------- signed login-state cookie ----------

export interface LoginState { state: string; nonce: string; verifier: string; returnTo: string; exp: number }

export function sign(secret: string, payload: LoginState): string {
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const mac = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  return `${body}.${mac}`;
}

export function unsign(secret: string, value: string | undefined): LoginState | null {
  if (typeof value !== 'string') return null;
  const [body, mac] = value.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(mac, 'base64url');
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as LoginState;
  } catch {
    return null;
  }
}

export function pkceChallenge(verifier: string): string {
  return b64url(crypto.createHash('sha256').update(verifier).digest());
}

// ---------- OIDC discovery ----------

export interface OidcMeta {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  end_session_endpoint?: string;
}

const g = globalThis as typeof globalThis & { __bugtrackerOidc?: { meta: OidcMeta; at: number } };

export async function discover(): Promise<OidcMeta> {
  const oidc = config().oidc;
  if (!oidc) throw new Error('OIDC is not configured');
  const c = g.__bugtrackerOidc;
  if (c && Date.now() - c.at < 3600_000) return c.meta;
  const res = await fetch(`${oidc.issuer}.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`OIDC discovery failed: HTTP ${res.status}`);
  const meta = (await res.json()) as OidcMeta;
  for (const k of ['authorization_endpoint', 'token_endpoint', 'issuer'] as const) {
    if (!meta[k]) throw new Error(`OIDC discovery document has no ${k}`);
  }
  g.__bugtrackerOidc = { meta, at: Date.now() };
  return meta;
}

export function decodeJwtPayload(jwt: unknown): Record<string, unknown> {
  const parts = typeof jwt === 'string' ? jwt.split('.') : [];
  if (parts.length !== 3) throw new Error('id_token is not a JWT');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
}

export async function createSession(userId: number): Promise<{ token: string; maxAge: number }> {
  const maxAge = Math.floor(config().sessionDays * 86400);
  const token = randomToken();
  await query('DELETE FROM {schema}.sessions WHERE expires_at < now()');
  await query(
    `INSERT INTO {schema}.sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [sha256hex(token), userId, maxAge],
  );
  return { token, maxAge };
}

export async function deleteSession(token: string | undefined): Promise<void> {
  if (token) await query('DELETE FROM {schema}.sessions WHERE token_hash = $1', [sha256hex(token)]);
}
