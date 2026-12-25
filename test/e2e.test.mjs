// End-to-end tests against the real production build (standalone server) and
// a real Postgres. Each run uses its own throwaway schema and drops it at the end.
// Run with `npm test` (builds into .test-build first). Database: DATABASE_URL, or
// DB_NAME (default ws_shru) on PGHOST (default 127.0.0.1). PGDATABASE is ignored, as in the app.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import pg from 'pg';

process.env.PGHOST ??= '127.0.0.1';
const dbName = process.env.DB_NAME || 'ws_shru';
const schema = `bugtracker_test_${process.pid}`;
const serverJs = path.resolve('.test-build/standalone/server.js');
const servers = [];
const db = new pg.Pool(process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL, max: 2 }
  : { database: dbName, max: 2 });
const sql = (s) => s.replaceAll('{schema}.', `${schema}.`);

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

async function startApp(env) {
  const port = await freePort();
  const child = spawn(process.execPath, [serverJs], {
    env: { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port), DB_SCHEMA: schema, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  servers.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`server exited:\n${log}`);
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.ok) return { base, log: () => log };
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server did not start:\n${log}`);
}

let base;
before(async () => {
  ({ base } = await startApp({ AUTH_MODE: 'header' }));
});

after(async () => {
  for (const c of servers) c.kill('SIGTERM');
  await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await db.end();
});

function call(user, method, p, body, extra = {}) {
  const headers = { accept: 'application/json', ...extra };
  if (user) headers['x-authentik-username'] = user;
  if (method !== 'GET' && !('x-requested-with' in extra)) headers['x-requested-with'] = 'bugtracker';
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: r.status === 204 ? null : await r.json().catch(() => null) }));
}

test('tables are created in DB_SCHEMA only, without project_groups', async () => {
  const { rows } = await db.query(
    `SELECT table_schema, table_name FROM information_schema.tables
      WHERE table_schema IN ($1, 'public')
        AND table_name IN ('users', 'project_groups', 'projects', 'bugs', 'comments', 'sessions')`, [schema]);
  assert.deepEqual(rows.map((r) => r.table_name).sort(), ['bugs', 'comments', 'projects', 'sessions', 'users']);
  assert.ok(rows.every((r) => r.table_schema === schema), JSON.stringify(rows));
});

test('requires sign-in', async () => {
  assert.equal((await call(null, 'GET', '/api/me')).status, 401);
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Not signed in/);
});

test('rejects state changes without the CSRF header', async () => {
  const r = await call('alice', 'POST', '/api/projects', { name: 'x' }, { 'x-requested-with': 'nope' });
  assert.equal(r.status, 403);
});

test('security headers are set', async () => {
  const r = await fetch(`${base}/`, { headers: { 'x-authentik-username': 'alice' } });
  assert.match(r.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('full flow: project, typed issues, assign, status, comments, pages', async () => {
  const me = await call('alice', 'GET', '/api/me', undefined, { 'x-authentik-email': 'alice@example.org' });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.username, 'alice');
  assert.equal(me.body.user.email, 'alice@example.org');

  const p = await call('alice', 'POST', '/api/projects', { name: 'API', description: 'core' });
  assert.equal(p.status, 201);
  assert.equal(p.body.open_count, 0);
  assert.equal('group_id' in p.body, false);
  assert.equal((await call('alice', 'POST', '/api/projects', { name: 'api' })).status, 409);

  const b = await call('alice', 'POST', `/api/projects/${p.body.id}/bugs`, { title: '  Crash on save  ', priority: 'critical' });
  assert.equal(b.status, 201);
  assert.equal(b.body.title, 'Crash on save');
  assert.equal(b.body.type, 'bug', 'type defaults to bug');
  assert.equal(b.body.status, 'open');
  assert.equal(b.body.assignee, null);
  assert.match(b.body.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);

  const d = await call('alice', 'POST', `/api/projects/${p.body.id}/bugs`,
    { title: '<img src=x onerror=alert(1)>', type: 'design', priority: 'low', assign_to_me: true });
  assert.equal(d.status, 201);
  assert.equal(d.body.type, 'design');
  assert.equal(d.body.assignee.username, 'alice');

  assert.equal((await call('alice', 'POST', `/api/projects/${p.body.id}/bugs`, { title: 't', type: 'epic' })).status, 400);
  assert.equal((await call('alice', 'POST', `/api/projects/${p.body.id}/bugs`, { title: 't', priority: 'urgent' })).status, 400);
  assert.equal((await call('alice', 'POST', '/api/projects/999999/bugs', { title: 't' })).status, 404);

  // type change
  const t = await call('alice', 'PATCH', `/api/bugs/${b.body.id}`, { type: 'improvement' });
  assert.equal(t.body.type, 'improvement');
  assert.equal((await call('alice', 'PATCH', `/api/bugs/${b.body.id}`, { type: 'nope' })).status, 400);
  await call('alice', 'PATCH', `/api/bugs/${b.body.id}`, { type: 'bug' });

  // bob assigns himself; alice cannot unassign bob
  const a = await call('bob', 'POST', `/api/bugs/${b.body.id}/assign`);
  assert.equal(a.body.assignee.username, 'bob');
  assert.equal((await call('alice', 'POST', `/api/bugs/${b.body.id}/unassign`)).status, 403);

  const st = await call('bob', 'PATCH', `/api/bugs/${b.body.id}`, { status: 'in_progress' });
  assert.equal(st.body.status, 'in_progress');
  assert.equal((await call('bob', 'PATCH', `/api/bugs/${b.body.id}`, { status: 'done' })).status, 400);

  const c = await call('alice', 'POST', `/api/bugs/${b.body.id}/comments`, { body: '<script>x</script>' });
  assert.equal(c.status, 201);
  assert.equal((await call('alice', 'POST', `/api/bugs/${b.body.id}/comments`, { body: '   ' })).status, 400);
  const detail = await call('bob', 'GET', `/api/bugs/${b.body.id}`);
  assert.equal(detail.body.comments.length, 1);
  assert.equal(detail.body.comments[0].author.username, 'alice');
  assert.equal(detail.body.comment_count, 1);

  // filters
  const ids = async (q) => (await call('bob', 'GET', `/api/bugs${q}`)).body.map((x) => x.id).sort();
  assert.deepEqual(await ids('?assignee=me'), [b.body.id]);
  assert.deepEqual(await ids('?type=design'), [d.body.id]);
  assert.deepEqual(await ids('?type=bug,design'), [b.body.id, d.body.id].sort());
  assert.deepEqual(await ids('?status=open,in_progress&priority=critical'), [b.body.id]);
  assert.deepEqual(await ids('?q=CRASH'), [b.body.id]);
  assert.deepEqual(await ids('?q=%25'), [], '% is matched literally');
  assert.equal((await call('bob', 'GET', '/api/bugs?type=epic')).status, 400);

  const dash = await call('bob', 'GET', '/api/dashboard');
  assert.equal(dash.body.status.in_progress, 1);
  assert.equal(dash.body.status.open, 1);
  assert.equal(dash.body.open_by_priority.critical, 1);
  assert.equal(dash.body.open_by_type.bug, 1);
  assert.equal(dash.body.open_by_type.design, 1);
  assert.equal(dash.body.assigned_to_me.length, 1);

  // comment deletion
  assert.equal((await call('bob', 'DELETE', `/api/comments/${c.body.id}`)).status, 403);
  assert.equal((await call('alice', 'DELETE', `/api/comments/${c.body.id}`)).status, 204);

  assert.equal((await call('bob', 'POST', `/api/bugs/${b.body.id}/unassign`)).body.assignee, null);
  const edit = await call('alice', 'PATCH', `/api/projects/${p.body.id}`, { name: 'API v2' });
  assert.equal(edit.body.name, 'API v2');

  // server-rendered pages
  const page = async (u) => {
    const r = await fetch(base + u, { headers: { 'x-authentik-username': 'alice' } });
    return { status: r.status, html: await r.text() };
  };
  const home = await page('/');
  assert.equal(home.status, 200);
  assert.match(home.html, /Dashboard/);
  assert.match(home.html, /API v2/);
  const bugPage = await page(`/bugs/${d.body.id}`);
  assert.equal(bugPage.status, 200);
  assert.ok(bugPage.html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'title is escaped');
  assert.ok(!bugPage.html.includes('<img src=x'), 'no raw markup from user text');
  assert.match(bugPage.html, /Design/);
  assert.equal((await page(`/projects/${p.body.id}?type=design`)).status, 200);
  assert.match((await page('/bugs?type=epic')).html, /Invalid filter/);
  assert.equal((await page('/bugs/99999999')).status, 404);
  assert.equal((await page('/bugs/abc')).status, 404);
  assert.equal((await page('/projects/99999999')).status, 404);
});

test('input validation', async () => {
  assert.equal((await call('alice', 'GET', '/api/bugs/abc')).status, 400);
  assert.equal((await call('alice', 'GET', '/api/bugs/99999999')).status, 404);
  assert.equal((await call('alice', 'POST', '/api/projects', ['x'])).status, 400);
  assert.equal((await call('alice', 'POST', '/api/projects', { name: 'x'.repeat(101) })).status, 400);
  assert.equal((await call('alice', 'POST', '/api/projects', { name: 42 })).status, 400);
  const raw = await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: { 'x-authentik-username': 'alice', 'x-requested-with': 'bugtracker', 'content-type': 'application/json' },
    body: '{bad json',
  });
  assert.equal(raw.status, 400);
  const big = await call('alice', 'POST', '/api/projects', { name: 'x', description: 'y'.repeat(200 * 1024) });
  assert.equal(big.status, 413);
  const unknown = await call('alice', 'GET', '/api/nothing/here');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'API route not found');
});

// ---------- OIDC mode against a stand-in authentik ----------

test('OIDC sign-in, session, sign-out', async () => {
  const clientId = 'bt-client';
  const clientSecret = 's3cr:et/+';
  const codes = new Map();
  let issuer;
  const idp = http.createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    if (url.pathname === '/o/bugs/.well-known/openid-configuration') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({
        issuer: `${issuer}o/bugs/`, authorization_endpoint: `${issuer}authorize`,
        token_endpoint: `${issuer}token`, end_session_endpoint: `${issuer}end`,
      }));
    }
    if (url.pathname === '/authorize') {
      const code = crypto.randomUUID();
      codes.set(code, url.searchParams);
      res.statusCode = 302;
      res.setHeader('location', `${url.searchParams.get('redirect_uri')}?code=${code}&state=${url.searchParams.get('state')}`);
      return res.end();
    }
    if (url.pathname === '/token') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      const [id, secret] = Buffer.from(req.headers.authorization.split(' ')[1], 'base64').toString().split(':').map(decodeURIComponent);
      const ap = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      const challenge = crypto.createHash('sha256').update(form.get('code_verifier') || '').digest('base64url');
      if (id !== clientId || secret !== clientSecret || !ap || challenge !== ap.get('code_challenge')
          || form.get('redirect_uri') !== ap.get('redirect_uri')) {
        res.statusCode = 400;
        return res.end('{"error":"invalid_grant"}');
      }
      const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const idToken = `${enc({ alg: 'RS256' })}.${enc({
        iss: `${issuer}o/bugs/`, aud: clientId, sub: 'u1', nonce: ap.get('nonce'),
        exp: Math.floor(Date.now() / 1000) + 300, preferred_username: 'carol', email: 'carol@example.org', name: 'Carol',
      })}.sig`;
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ access_token: 'at', id_token: idToken, token_type: 'Bearer' }));
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise((r) => idp.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${idp.address().port}/`;
  try {
    const app = await startApp({
      AUTH_MODE: 'oidc', OIDC_ISSUER: `${issuer}o/bugs`, OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret,
      PUBLIC_URL: 'http://app.example', SESSION_SECRET: 'x'.repeat(40),
    });
    const ab = app.base;

    // Header identity is ignored in OIDC mode.
    const spoof = await fetch(`${ab}/api/me`, { headers: { 'x-authentik-username': 'alice' } });
    assert.equal(spoof.status, 401);
    assert.equal((await spoof.json()).login, '/auth/login');

    const login = await fetch(`${ab}/auth/login?return_to=/bugs?type=design`, { redirect: 'manual' });
    assert.equal(login.status, 302);
    const loginCookie = login.headers.getSetCookie().find((c) => c.startsWith('bt_login=')).split(';')[0];
    const authz = new URL(login.headers.get('location'));
    assert.equal(authz.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(authz.searchParams.get('redirect_uri'), 'http://app.example/auth/callback');

    const cb = new URL((await fetch(authz, { redirect: 'manual' })).headers.get('location'));
    const wrong = await fetch(`${ab}/auth/callback?code=${cb.searchParams.get('code')}&state=wrong`,
      { headers: { cookie: loginCookie }, redirect: 'manual' });
    assert.equal(wrong.status, 400);
    assert.equal((await fetch(`${ab}/auth/callback${cb.search}`, { redirect: 'manual' })).status, 400, 'no login cookie');

    const done = await fetch(`${ab}/auth/callback${cb.search}`, { headers: { cookie: loginCookie }, redirect: 'manual' });
    assert.equal(done.status, 302, app.log());
    assert.equal(done.headers.get('location'), 'http://app.example/bugs?type=design');
    const sessionCookie = done.headers.getSetCookie().find((c) => c.startsWith('bt_session=')).split(';')[0];
    const token = decodeURIComponent(sessionCookie.split('=')[1]);
    const stored = await db.query(sql('SELECT token_hash FROM {schema}.sessions'));
    assert.ok(stored.rows.length > 0 && stored.rows.every((r) => r.token_hash !== token), 'raw token is not stored');

    const me = await fetch(`${ab}/api/me`, { headers: { cookie: sessionCookie } });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.user.username, 'carol');
    assert.equal(meBody.user.display_name, 'Carol');

    const out = await fetch(`${ab}/auth/logout`, { method: 'POST', headers: { cookie: sessionCookie, 'x-requested-with': 'bugtracker' } });
    assert.equal((await out.json()).redirect, `${issuer}end`);
    assert.equal((await fetch(`${ab}/api/me`, { headers: { cookie: sessionCookie } })).status, 401);
  } finally {
    idp.closeAllConnections();
    idp.close();
  }
});

test('header mode logout points at the authentik outpost', async () => {
  const r = await call('alice', 'POST', '/auth/logout');
  assert.equal(r.body.redirect, '/outpost.goauthentik.io/sign_out');
  assert.equal((await call('alice', 'POST', '/auth/logout', undefined, { 'x-requested-with': 'no' })).status, 403);
});

test('fonts come through the app and the storage address stays on the server', async () => {
  let hits = 0;
  const storage = http.createServer((req, res) => {
    hits++;
    if (req.url === '/bucket/Helvetica.ttf') return res.end('font-bytes');
    res.writeHead(400).end();
  });
  await new Promise((r) => storage.listen(0, '127.0.0.1', r));
  const source = `http://127.0.0.1:${storage.address().port}/bucket`;
  try {
    const app = await startApp({ AUTH_MODE: 'header', FONT_BASE_URL: source });
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${app.base}/fonts/Helvetica.ttf`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), 'font/ttf');
      assert.equal(await r.text(), 'font-bytes');
    }
    assert.equal(hits, 1, 'the second request uses the copy in memory');
    assert.equal((await fetch(`${app.base}/fonts/Helvetica-Bold.ttf`)).status, 502);
    assert.equal((await fetch(`${app.base}/fonts/other.ttf`)).status, 404);
    assert.equal((await fetch(`${app.base}/fonts/..%2Fsecret`)).status, 404);
    assert.equal(hits, 2, 'unknown names are never requested from storage');
    const html = await (await fetch(app.base, { headers: { 'x-authentik-username': 'alice' } })).text();
    assert.match(html, /\/fonts\/Helvetica\.ttf/);
    assert.ok(!html.includes(source));
  } finally {
    storage.closeAllConnections();
    storage.close();
  }
});
