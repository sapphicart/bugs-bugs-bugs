import 'server-only';

// Reads and checks configuration from environment variables at run time.
// Fails fast on a bad value.

export type AuthMode = 'oidc' | 'header' | 'dev';

// An S3-compatible bucket for images.
export interface StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface Config {
  dbSchema: string;
  dbName: string;
  databaseUrl?: string;
  authMode: AuthMode;
  headerUser: string;
  headerEmail: string;
  headerName: string;
  logoutUrl: string;
  devUser: string;
  sessionDays: number;
  publicUrl?: string;
  storage?: StorageConfig;
  mcpOauth?: { issuer: string; clientIds: string[] };
  oidc?: {
    issuer: string;
    clientId: string;
    clientSecret: string;
    publicUrl: string;
    scopes: string;
    sessionSecret: string;
    secureCookies: boolean;
  };
}

// PUBLIC_URL without the last slash. A wrong value would put wrong links in Claude's answers.
function publicUrlFrom(env: NodeJS.ProcessEnv): string | undefined {
  if (!env.PUBLIC_URL) return undefined;
  if (!/^https?:\/\/[^\s/]+(\/\S*)?$/.test(env.PUBLIC_URL)) throw new Error('PUBLIC_URL must be an http(s) address');
  return env.PUBLIC_URL.replace(/\/+$/, '');
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const v = env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const authMode = (env.AUTH_MODE || 'header').toLowerCase();
  if (authMode !== 'oidc' && authMode !== 'header' && authMode !== 'dev') {
    throw new Error(`AUTH_MODE must be oidc, header or dev (got "${authMode}")`);
  }
  // Production uses bugtracker_prod; every other environment uses bugtracker_dev.
  // bugtracker_prod holds real data only: do not point a dev or test server at it.
  const dbSchema = env.DB_SCHEMA || (env.NODE_ENV === 'production' ? 'bugtracker_prod' : 'bugtracker_dev');
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(dbSchema)) {
    throw new Error('DB_SCHEMA must be a lower-case SQL identifier');
  }
  // The database is chosen here, not by PGDATABASE: a shell can export
  // PGDATABASE to a different, read-only database.
  const dbName = env.DB_NAME || 'ws_shru';
  const sessionDays = Number(env.SESSION_DAYS || 7);
  if (!(sessionDays > 0)) throw new Error('SESSION_DAYS must be a positive number');

  const cfg: Config = {
    dbSchema,
    dbName,
    databaseUrl: env.DATABASE_URL || undefined, // undefined: PG* variables and ~/.pgpass
    authMode,
    headerUser: (env.AUTH_HEADER_USERNAME || 'x-authentik-username').toLowerCase(),
    headerEmail: (env.AUTH_HEADER_EMAIL || 'x-authentik-email').toLowerCase(),
    headerName: (env.AUTH_HEADER_NAME || 'x-authentik-name').toLowerCase(),
    logoutUrl: env.AUTH_LOGOUT_URL || '/outpost.goauthentik.io/sign_out',
    devUser: env.DEV_USER || 'dev',
    sessionDays,
    publicUrl: publicUrlFrom(env),
  };

  // Optional OAuth sign-in for the Claude connector (/mcp). Personal tokens work without it.
  if (env.MCP_OIDC_ISSUER || env.MCP_OIDC_CLIENT_ID) {
    if (!cfg.publicUrl) throw new Error('MCP_OIDC_ISSUER needs PUBLIC_URL');
    cfg.mcpOauth = {
      issuer: required(env, 'MCP_OIDC_ISSUER').replace(/\/+$/, '') + '/',
      clientIds: required(env, 'MCP_OIDC_CLIENT_ID').split(',').map((s) => s.trim()).filter(Boolean),
    };
  }

  // Optional: without it, users cannot add images.
  if (['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].some((k) => env[k])) {
    const endpoint = required(env, 'S3_ENDPOINT').replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s/]+$/.test(endpoint)) throw new Error('S3_ENDPOINT must be an http(s) address without a path');
    const prefix = env.S3_PREFIX || '';
    if (prefix && !/^([A-Za-z0-9._-]+\/)+$/.test(prefix)) throw new Error('S3_PREFIX must be a folder that ends with "/"');
    cfg.storage = {
      endpoint,
      region: required(env, 'S3_REGION'),
      bucket: required(env, 'S3_BUCKET'),
      prefix,
      accessKeyId: required(env, 'S3_ACCESS_KEY_ID'),
      secretAccessKey: required(env, 'S3_SECRET_ACCESS_KEY'),
    };
  }

  if (authMode === 'oidc') {
    const publicUrl = required(env, 'PUBLIC_URL').replace(/\/+$/, '');
    const sessionSecret = required(env, 'SESSION_SECRET');
    if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
    cfg.oidc = {
      // Issuer of the authentik application, e.g. https://auth.example.org/application/o/bugs/
      issuer: required(env, 'OIDC_ISSUER').replace(/\/+$/, '') + '/',
      clientId: required(env, 'OIDC_CLIENT_ID'),
      clientSecret: required(env, 'OIDC_CLIENT_SECRET'),
      publicUrl,
      scopes: env.OIDC_SCOPES || 'openid profile email',
      sessionSecret,
      secureCookies: publicUrl.startsWith('https://'),
    };
  }

  if (authMode === 'dev' && env.NODE_ENV === 'production') {
    throw new Error('AUTH_MODE=dev is not allowed in a production build');
  }
  return cfg;
}

let cached: Config | undefined;
export function config(): Config {
  if (!cached) cached = loadConfig();
  return cached;
}
