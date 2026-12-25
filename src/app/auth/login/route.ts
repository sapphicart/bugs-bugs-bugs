import { NextResponse, type NextRequest } from 'next/server';
import { config } from '@/lib/config';
import { BASE_PATH } from '@/lib/constants';
import {
  LOGIN_COOKIE, LOGIN_TTL_SECONDS, discover, pkceChallenge, randomToken, safeReturnTo, sign,
} from '@/lib/auth';
import { errorResponse } from '@/lib/http';

export async function GET(req: NextRequest) {
  const cfg = config();
  if (!cfg.oidc) return Response.json({ error: 'Sign-in is handled by the proxy in this mode' }, { status: 404 });
  try {
    const meta = await discover();
    const verifier = randomToken();
    const state = randomToken();
    const nonce = randomToken();
    const payload = {
      state, nonce, verifier,
      returnTo: safeReturnTo(req.nextUrl.searchParams.get('return_to')),
      exp: Date.now() + LOGIN_TTL_SECONDS * 1000,
    };
    const url = new URL(meta.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: cfg.oidc.clientId,
      redirect_uri: `${cfg.oidc.publicUrl}${BASE_PATH}/auth/callback`,
      scope: cfg.oidc.scopes,
      state,
      nonce,
      code_challenge: pkceChallenge(verifier),
      code_challenge_method: 'S256',
    }).toString();
    const res = NextResponse.redirect(url, 302);
    res.cookies.set(LOGIN_COOKIE, sign(cfg.oidc.sessionSecret, payload), {
      httpOnly: true, sameSite: 'lax', secure: cfg.oidc.secureCookies, path: `${BASE_PATH}/auth`, maxAge: LOGIN_TTL_SECONDS,
    });
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
