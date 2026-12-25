import { NextResponse, type NextRequest } from 'next/server';
import { config } from '@/lib/config';
import { BASE_PATH, CSRF_HEADER, CSRF_VALUE } from '@/lib/constants';
import { SESSION_COOKIE, deleteSession, discover } from '@/lib/auth';
import { errorResponse } from '@/lib/http';

export async function POST(req: NextRequest) {
  if (req.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
    return Response.json({ error: `Missing ${CSRF_HEADER} header` }, { status: 403 });
  }
  try {
    const cfg = config();
    let redirect = `${BASE_PATH}/`;
    if (cfg.oidc) {
      await deleteSession(req.cookies.get(SESSION_COOKIE)?.value);
      const meta = await discover().catch(() => null);
      if (meta?.end_session_endpoint) redirect = meta.end_session_endpoint;
    } else if (cfg.authMode === 'header') {
      redirect = cfg.logoutUrl; // sign-out path of the authentik forward-auth outpost
    }
    const res = NextResponse.json({ ok: true, redirect });
    if (cfg.oidc) {
      res.cookies.set(SESSION_COOKIE, '', {
        httpOnly: true, sameSite: 'lax', secure: cfg.oidc.secureCookies, path: BASE_PATH || '/', maxAge: 0,
      });
    }
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
