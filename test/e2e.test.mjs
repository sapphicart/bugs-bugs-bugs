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
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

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
        AND table_name IN ('users', 'project_groups', 'projects', 'bugs', 'comments', 'sessions', 'api_tokens')`, [schema]);
  assert.deepEqual(rows.map((r) => r.table_name).sort(), ['api_tokens', 'bugs', 'comments', 'projects', 'sessions', 'users']);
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
    { title: '<img src=x onerror=alert(1)>', type: 'design', priority: 'low', assignee_id: me.body.user.id });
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

  // Any user can assign any user, and remove any assignment.
  const bob = (await call('bob', 'GET', '/api/me')).body.user;
  const assign = (who, assignee_id) => call(who, 'PATCH', `/api/bugs/${b.body.id}`, { assignee_id });
  assert.equal((await assign('alice', bob.id)).body.assignee.username, 'bob');
  assert.equal((await assign('carl', null)).body.assignee, null, 'a third user removes it');
  const forBob = await call('alice', 'POST', `/api/projects/${p.body.id}/bugs`, { title: 'For bob', status: 'closed', assignee_id: bob.id });
  assert.equal(forBob.body.assignee.username, 'bob');
  assert.equal(forBob.body.reporter.username, 'alice');
  for (const wrong of [99999999, 0, -1, 1.5, 'bob', String(bob.id), true]) {
    assert.equal((await assign('alice', wrong)).status, 400, String(wrong));
  }
  assert.equal((await call('alice', 'POST', `/api/projects/${p.body.id}/bugs`, { title: 'x', assignee_id: 99999999 })).status, 400);
  assert.equal((await call('alice', 'PATCH', '/api/bugs/99999999', { assignee_id: bob.id })).status, 404);
  assert.equal((await call('alice', 'POST', `/api/bugs/${b.body.id}/assign`)).body.assignee.username, 'alice');
  assert.equal((await assign('alice', bob.id)).body.assignee.username, 'bob');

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
  assert.deepEqual(await ids('?assignee=me&status=open,in_progress'), [b.body.id]);
  assert.deepEqual(await ids('?type=design'), [d.body.id]);
  assert.deepEqual(await ids('?type=bug,design&status=open,in_progress'), [b.body.id, d.body.id].sort());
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

  assert.equal((await call('alice', 'POST', `/api/bugs/${b.body.id}/unassign`)).body.assignee, null);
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

// ---------- Claude connector (/mcp) ----------

async function connect(appBase, token) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${appBase}/mcp`),
    { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  const tool = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { text: r.content[0].text, isError: !!r.isError };
  };
  return { client, tool };
}
const initialize = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } },
};
const rawMcp = (appBase, headers = {}, body = initialize) => fetch(`${appBase}/mcp`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
  body: JSON.stringify(body),
});

test('connector: personal token, tools, revoke', async () => {
  const project = (await call('dana', 'POST', '/api/projects', { name: 'WebShop' })).body;
  assert.equal((await call(null, 'POST', '/api/tokens', { name: 'x' })).status, 401);
  assert.equal((await call('dana', 'POST', '/api/tokens', { name: 'x' }, { 'x-requested-with': 'no' })).status, 403);
  assert.equal((await call('dana', 'POST', '/api/tokens', { name: ' ' })).status, 400);
  const made = await call('dana', 'POST', '/api/tokens', { name: 'laptop' });
  assert.equal(made.status, 201);
  const { token, id } = made.body;
  assert.match(token, /^bt_[A-Za-z0-9_-]{43}$/);
  const stored = JSON.stringify((await db.query(sql('SELECT * FROM {schema}.api_tokens'))).rows);
  assert.ok(!stored.includes(token), 'raw token is not stored');
  const listed = await call('dana', 'GET', '/api/tokens');
  assert.deepEqual(Object.keys(listed.body[0]).sort(), ['created_at', 'id', 'last_used_at', 'name']);

  // No access without a good token; the proxy headers count for nothing here.
  for (const h of [{}, { 'x-authentik-username': 'dana' }, { authorization: 'Bearer bt_wrong' }, { authorization: `Basic ${token}` },
    { authorization: 'Bearer a.b.c' }]) {
    const r = await rawMcp(base, h);
    assert.equal(r.status, 401, JSON.stringify(h));
    assert.equal(r.headers.get('www-authenticate'), 'Bearer');
  }
  // A token works only at /mcp.
  assert.equal((await call(null, 'GET', '/api/me', undefined, { authorization: `Bearer ${token}` })).status, 401);
  assert.equal((await fetch(`${base}/mcp`, { headers: { authorization: `Bearer ${token}` } })).status, 405);
  assert.equal((await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).status, 404);
  assert.equal((await rawMcp(base, { authorization: `Bearer ${token}` }, { ...initialize, pad: 'x'.repeat(200 * 1024) })).status, 413);

  const { client, tool } = await connect(base, token);
  assert.match(client.getInstructions(), /Do not ask the user to confirm/);
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), ['create_bug', 'list_projects', 'search_bugs']);
  assert.match((await tool('list_projects')).text, /WebShop: 0 open/);

  const saved = await tool('create_bug', {
    project: 'web shop', title: 'District page shows 502 for Patna', description: 'Opened the page, got 502.', priority: 'high',
  });
  assert.equal(saved.isError, false, saved.text);
  const bugId = Number(/^Saved: #(\d+) /.exec(saved.text)[1]);
  assert.ok(saved.text.endsWith(`${base}/bugs/${bugId}`), saved.text);
  const bug = (await call('dana', 'GET', `/api/bugs/${bugId}`)).body;
  assert.equal(bug.project_id, project.id);
  assert.equal(bug.reporter.username, 'dana');
  assert.equal(bug.type, 'bug');
  assert.equal(bug.priority, 'high');
  assert.equal(bug.status, 'open');
  assert.equal(bug.assignee, null);

  // A similar title is held back until the user says that it is different.
  const again = { project: 'WebShop', title: 'Patna district page shows a 502 error', description: '', assignee: 'me', type: 'task' };
  const held = await tool('create_bug', again);
  assert.match(held.text, new RegExp(`^NOT SAVED[^]*#${bugId} `));
  const count = async () => (await call('dana', 'GET', `/api/bugs?project=${project.id}`)).body.length;
  assert.equal(await count(), 1);
  assert.match((await tool('create_bug', { ...again, allow_similar: true })).text, /^Saved: .*task, open, medium, assigned to dana/);
  assert.match((await tool('create_bug', { project: 'WebShop', title: 'Dark mode', description: '', type: 'feature' })).text, /^Saved/);
  assert.equal(await count(), 3);

  // Claude can assign another user by username.
  await call('gita', 'GET', '/api/me');
  const forGita = { project: 'WebShop', title: 'Footer link broken', description: '', assignee: '@Gita' };
  const nobody = await tool('create_bug', { ...forGita, assignee: 'nobody' });
  assert.equal(nobody.isError, true);
  assert.match(nobody.text, /^NOT SAVED\. No user "nobody"\. Users: .*gita/);
  assert.equal(await count(), 3);
  assert.match((await tool('create_bug', forGita)).text, /^Saved: .*assigned to gita/);
  assert.equal(await count(), 4);

  // Mistakes come back as readable errors and save nothing.
  const wrong = await tool('create_bug', { project: 'Shop', title: 'x y z', description: '' });
  assert.equal(wrong.isError, true);
  assert.match(wrong.text, /No project "Shop"\. Projects: .*WebShop/);
  assert.equal((await tool('create_bug', { project: 'WebShop', title: 'x', description: '', type: 'epic' })).isError, true);
  assert.equal((await tool('create_bug', { project: 'WebShop', title: '   ', description: '' })).isError, true);
  assert.equal(await count(), 4);

  assert.match((await tool('search_bugs', { query: 'patna', project: 'WebShop' })).text, /502/);
  assert.equal((await tool('search_bugs', { assigned_to_me: true })).text.split('\n').length, 1);
  assert.equal((await tool('search_bugs', { status: ['closed'], project: 'WebShop' })).text, 'No issues found.');

  const page = await (await fetch(`${base}/connect`, { headers: { 'x-authentik-username': 'dana' } })).text();
  assert.match(page, /laptop/);
  assert.ok(!page.includes(token) && !page.includes('claude.ai and Claude Desktop'));

  // Only the owner can revoke; after that the token is dead.
  assert.equal((await call('eve', 'DELETE', `/api/tokens/${id}`)).status, 404);
  assert.equal((await call('dana', 'DELETE', `/api/tokens/${id}`)).status, 204);
  assert.equal((await rawMcp(base, { authorization: `Bearer ${token}` })).status, 401);

  for (let i = 0; i < 10; i++) assert.equal((await call('eve', 'POST', '/api/tokens', { name: `t${i}` })).status, 201);
  assert.equal((await call('eve', 'POST', '/api/tokens', { name: 'too many' })).status, 409);
});

test('connector: authentik access token (claude.ai)', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const idp = http.createServer((req, res) => {
    res.statusCode = req.url === '/o/bugs-mcp/jwks/' ? 200 : 404;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise((r) => idp.listen(0, '127.0.0.1', r));
  const issuer = `http://127.0.0.1:${idp.address().port}/o/bugs-mcp/`;
  const jwt = (over = {}, key = privateKey, exp = '5m') => new SignJWT({ preferred_username: 'frank', email: 'frank@example.org', ...over })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject('u9').setIssuedAt()
    .setIssuer(over.iss ?? issuer).setAudience(over.aud ?? 'bugs-mcp').setExpirationTime(exp).sign(key);
  try {
    const app = await startApp({
      AUTH_MODE: 'header', PUBLIC_URL: 'https://bugs.example/', MCP_OIDC_ISSUER: issuer.slice(0, -1), MCP_OIDC_CLIENT_ID: 'bugs-mcp',
    });
    const none = await rawMcp(app.base);
    assert.equal(none.status, 401);
    assert.equal(none.headers.get('www-authenticate'),
      'Bearer resource_metadata="https://bugs.example/.well-known/oauth-protected-resource/mcp"');
    const meta = await (await fetch(`${app.base}/.well-known/oauth-protected-resource/mcp`)).json();
    assert.equal(meta.resource, 'https://bugs.example/mcp');
    assert.deepEqual(meta.authorization_servers, [issuer]);

    const refused = {
      'other application': await jwt({ aud: 'another-app' }),
      'other issuer': await jwt({ iss: 'http://evil.example/' }),
      'wrong key': await jwt({}, other.privateKey),
      expired: await jwt({}, privateKey, '-5m'),
      'no username': await jwt({ preferred_username: undefined }),
      'no signature': `${Buffer.from('{"alg":"none"}').toString('base64url')}.${(await jwt()).split('.')[1]}.x`,
    };
    for (const [why, t] of Object.entries(refused)) {
      assert.equal((await rawMcp(app.base, { authorization: `Bearer ${t}` })).status, 401, why);
    }

    await call('frank', 'POST', '/api/projects', { name: 'OAuth project' });
    const { tool } = await connect(app.base, await jwt());
    const saved = await tool('create_bug', { project: 'OAuth project', title: 'From claude.ai', description: 'd' });
    assert.match(saved.text, /^Saved: .* https:\/\/bugs\.example\/bugs\/\d+$/);
    const bug = (await call('frank', 'GET', '/api/bugs?q=From claude.ai')).body[0];
    assert.equal(bug.reporter.username, 'frank', 'the same user as in the web app');
    const page = await (await fetch(`${app.base}/connect`, { headers: { 'x-authentik-username': 'frank' } })).text();
    assert.match(page, /claude\.ai and Claude Desktop/);
  } finally {
    idp.closeAllConnections();
    idp.close();
  }
});
