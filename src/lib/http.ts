import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { userFrom, loginPath } from './auth';
import { config } from './config';
import { HttpError, type User } from './service';
import { CSRF_HEADER, CSRF_VALUE } from './constants';

const MAX_BODY_BYTES = 100 * 1024;

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) return json({ error: err.message }, err.status);
  const code = (err as { code?: string } | null)?.code;
  if (code === '23514') return json({ error: 'Value out of the allowed range' }, 400);
  console.error(err);
  return json({ error: 'Internal server error' }, 500);
}

// CSRF protection: every state-changing request must carry a custom header.
// Browsers do not send custom headers cross-site without a CORS preflight,
// and this app answers no preflight.
function checkCsrf(req: NextRequest): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  if (req.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
    throw new HttpError(403, `Missing ${CSRF_HEADER} header`);
  }
}

export async function readJson(req: NextRequest): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, 'Request too large');
  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) throw new HttpError(413, 'Request too large');
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

// Reads a binary body. Stops as soon as it is larger than max, also when content-length is missing.
export async function readBytes(req: NextRequest, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new HttpError(413, `The file is larger than ${Math.floor(max / 1024 / 1024)} MB`);
  if (Number(req.headers.get('content-length') || 0) > max) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return all;
}

type Handler<C> = (req: NextRequest, user: User, ctx: C) => Promise<Response>;

// Wraps an API route handler: CSRF check, sign-in check, error handling.
export function api<C>(fn: Handler<C>): (req: NextRequest, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    try {
      checkCsrf(req);
      const user = await userFrom(req.headers, req.cookies);
      if (!user) {
        return json({ error: 'Not signed in', login: config().authMode === 'oidc' ? loginPath() : null }, 401);
      }
      return await fn(req, user, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
