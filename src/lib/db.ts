import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import pg from 'pg';
import pgPass from 'pgpass';
import { config } from './config';

// bigint (int8) ids and counts come back as JS numbers; they stay far below 2^53.
pg.types.setTypeParser(20, (v: string) => Number(v));
// Timestamps come back as ISO strings (the same in JSON and in server-rendered pages).
// Installed once per process: a dev hot reload runs this module again, and a
// second wrap would call toISOString() on a string.
const marks = globalThis as typeof globalThis & { __bugtrackerTsParser?: boolean };
if (!marks.__bugtrackerTsParser) {
  const parseTimestamptz = pg.types.getTypeParser(1184);
  pg.types.setTypeParser(1184, (v: string) => (parseTimestamptz(v) as Date).toISOString());
  marks.__bugtrackerTsParser = true;
}

// SQL in this app names tables as {schema}.name. The schema is put in here and
// not set with search_path, because a connection pooler (as on the team server)
// can drop startup options and share server sessions between clients.
// DB_SCHEMA is checked as a plain identifier in config.ts.
export function qualify(sql: string, schema: string): string {
  return sql.replaceAll('{schema}.', `${schema}.`);
}

interface DbState {
  pool: pg.Pool;
  ready: Promise<void>;
}

// One pool per process, kept on globalThis so dev hot reloads do not open new pools.
const g = globalThis as typeof globalThis & { __bugtrackerDb?: DbState };

async function migrate(pool: pg.Pool, schema: string): Promise<void> {
  const sql = await fs.readFile(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // One migrator at a time, even with several app instances.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('bugtracker-migrate'))");
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await client.query(qualify(sql, schema));
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Without a password in DATABASE_URL or PGPASSWORD, look it up in ~/.pgpass
// (pg's own ~/.pgpass support is deprecated and logs a warning).
function passwordLookup(databaseUrl: string | undefined, dbName: string): (() => Promise<string>) | undefined {
  if (process.env.PGPASSWORD) return undefined;
  const u = databaseUrl ? new URL(databaseUrl) : null;
  if (u?.password) return undefined;
  const info = {
    host: (u?.hostname || process.env.PGHOST || 'localhost'),
    port: u?.port || process.env.PGPORT || 5432,
    database: u ? decodeURIComponent(u.pathname.slice(1)) : dbName,
    user: (u ? decodeURIComponent(u.username) : '') || process.env.PGUSER || os.userInfo().username,
  };
  info.database ||= info.user;
  return () => new Promise((resolve) => pgPass(info, (pw) => resolve(pw ?? '')));
}

function state(): DbState {
  if (g.__bugtrackerDb) return g.__bugtrackerDb;
  const cfg = config();
  // With DATABASE_URL, it decides everything. Without it, PG* variables give host and user, and
  // DB_NAME (default ws_shru) gives the database, so an exported PGDATABASE has no effect.
  const pool = new pg.Pool({
    connectionString: cfg.databaseUrl,
    database: cfg.databaseUrl ? undefined : cfg.dbName,
    max: 10,
    password: passwordLookup(cfg.databaseUrl, cfg.dbName),
  });
  const dbLabel = cfg.databaseUrl ? `${new URL(cfg.databaseUrl).pathname.slice(1)} (DATABASE_URL)` : cfg.dbName;
  console.log(`bug tracker: database ${dbLabel}, schema ${cfg.dbSchema}`);
  pool.on('error', (err) => console.error('postgres pool error:', err.message));
  const s: DbState = { pool, ready: Promise.resolve() };
  s.ready = migrate(pool, cfg.dbSchema).catch((err) => {
    // Let the next request try again instead of keeping a failed promise.
    g.__bugtrackerDb = undefined;
    pool.end().catch(() => {});
    throw err;
  });
  g.__bugtrackerDb = s;
  return s;
}

export type Row = Record<string, unknown>;

export async function query<T = Row>(sql: string, values: unknown[] = []): Promise<pg.QueryResult<T & pg.QueryResultRow>> {
  const s = state();
  await s.ready;
  return s.pool.query<T & pg.QueryResultRow>(qualify(sql, config().dbSchema), values);
}

export type Query = <T = Row>(sql: string, values?: unknown[]) => Promise<pg.QueryResult<T & pg.QueryResultRow>>;

// Runs fn in one transaction. q() inside fn uses the same connection.
export async function transaction<R>(fn: (q: Query) => Promise<R>): Promise<R> {
  const s = state();
  await s.ready;
  const schema = config().dbSchema;
  const client = await s.pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn((sql, values = []) => client.query(qualify(sql, schema), values));
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function ping(): Promise<boolean> {
  try {
    await query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
