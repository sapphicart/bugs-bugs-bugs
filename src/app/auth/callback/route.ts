import { NextResponse, type NextRequest } from 'next/server';
import { config } from '@/lib/config';
import { BASE_PATH } from '@/lib/constants';
import {
  LOGIN_COOKIE, SESSION_COOKIE, createSession, decodeJwtPayload, discover, safeReturnTo, unsign,
} from '@/lib/auth';
import { upsertUser } from '@/lib/service';

function plain(text: string, status: number, clearLogin: (r: NextResponse) => void) {
  const res = new NextResponse(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  clearLogin(res);
  return res;
}

export async function GET(req: NextRequest) {
  const cfg = config();
  const oidc = cfg.oidc;
  if (!oidc) return Response.json({ error: 'Sign-in is handled by the proxy in this mode' }, { status: 404 });
  const clearLogin = (r: NextResponse) => r.cookies.set(LOGIN_COOKIE, '', {
    httpOnly: true, sameSite: 'lax', secure: oidc.secureCookies, path: `${BASE_PATH}/auth`, maxAge: 0,
  });
  const sp = req.nextUrl.searchParams;
  try {
    const login = unsign(oidc.sessionSecret, req.cookies.get(LOGIN_COOKIE)?.value);
    if (sp.get('error')) return plain(`Sign-in refused by authentik: ${String(sp.get('error')).slice(0, 200)}`, 403, clearLogin);
    const state = sp.get('state');
    if (!login || login.exp < Date.now() || !state || state !== login.state) {
      return plain('Sign-in expired or invalid. Go back to the app and try again.', 400, clearLogin);
    }
    const code = sp.get('code');
    if (!code) return plain('Sign-in response has no code.', 400, clearLogin);

    const meta = await discover();
    const basic = Buffer.from(`${encodeURIComponent(oidc.clientId)}:${encodeURIComponent(oidc.clientSecret)}`).toString('base64');
    const tokenRes = await fetch(meta.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}`, accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: `${oidc.publicUrl}${BASE_PATH}/auth/callback`,
        code_verifier: login.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (!tokenRes.ok) {
      console.error('OIDC token exchange failed:', tokenRes.status, (await tokenRes.text()).slice(0, 500));
      return plain('Sign-in failed at the token exchange.', 502, clearLogin);
    }
    const tokens = (await tokenRes.json()) as { id_token?: string; access_token?: string };

    // The id_token comes straight from the token endpoint over TLS, so its
    // signature check may be skipped (OpenID Connect Core 3.1.3.7, item 6).
    // The other claims are still checked.
    const claims = decodeJwtPayload(tokens.id_token);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== meta.issuer) throw new Error('id_token issuer mismatch');
    if (!aud.includes(oidc.clientId)) throw new Error('id_token audience mismatch');
    if (aud.length > 1 && claims.azp && claims.azp !== oidc.clientId) throw new Error('id_token azp mismatch');
    if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw new Error('id_token expired');
    if (claims.nonce !== login.nonce) throw new Error('id_token nonce mismatch');

    let info: Record<string, unknown> = claims;
    if (!claims.preferred_username && meta.userinfo_endpoint && tokens.access_token) {
      const ui = await fetch(meta.userinfo_endpoint, {
        headers: { authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(10_000),
        cache: 'no-store',
      });
      if (ui.ok) {
        const body = (await ui.json()) as Record<string, unknown>;
        if (body.sub === claims.sub) info = { ...claims, ...body };
      }
    }
    const user = await upsertUser({
      username: info.preferred_username || info.email || info.sub,
      email: info.email,
      displayName: info.name,
    });
    if (!user) throw new Error('No usable username in the id_token');

    const session = await createSession(user.id);
    const res = NextResponse.redirect(`${oidc.publicUrl}${BASE_PATH}${safeReturnTo(login.returnTo)}`, 302);
    clearLogin(res);
    res.cookies.set(SESSION_COOKIE, session.token, {
      httpOnly: true, sameSite: 'lax', secure: oidc.secureCookies, path: BASE_PATH || '/', maxAge: session.maxAge,
    });
    return res;
  } catch (err) {
    console.error('OIDC callback failed:', err);
    return plain('Sign-in failed.', 500, clearLogin);
  }
}
