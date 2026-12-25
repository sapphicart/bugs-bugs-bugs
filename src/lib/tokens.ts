import 'server-only';
// Personal tokens for the Claude connector. A token acts as its owner, but only at /mcp.
import { query } from './db';
import { randomToken, sha256hex } from './auth';
import { HttpError, asObject, type User } from './service';

export interface ApiToken { id: number; name: string; created_at: string; last_used_at: string | null }

const PREFIX = 'bt_';
const MAX_TOKENS = 10;

export async function listTokens(user: User): Promise<ApiToken[]> {
  const { rows } = await query<ApiToken>(
    'SELECT id, name, created_at, last_used_at FROM {schema}.api_tokens WHERE user_id = $1 ORDER BY id DESC', [user.id]);
  return rows;
}

// The token itself is in this answer only; the database keeps its hash.
export async function createToken(user: User, body: unknown): Promise<ApiToken & { token: string }> {
  const raw = asObject(body).name;
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name || name.length > 100) throw new HttpError(400, 'name must have 1 to 100 characters');
  const token = PREFIX + randomToken();
  const { rows } = await query<ApiToken>(
    `INSERT INTO {schema}.api_tokens (user_id, name, token_hash)
     SELECT $1, $2, $3 WHERE (SELECT count(*) FROM {schema}.api_tokens WHERE user_id = $1) < $4
     RETURNING id, name, created_at, last_used_at`,
    [user.id, name, sha256hex(token), MAX_TOKENS]);
  if (!rows[0]) throw new HttpError(409, `You have ${MAX_TOKENS} tokens already. Revoke one first.`);
  return { ...rows[0], token };
}

export async function revokeToken(user: User, id: number): Promise<void> {
  const { rowCount } = await query('DELETE FROM {schema}.api_tokens WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (!rowCount) throw new HttpError(404, 'Token not found');
}

export async function userFromToken(token: string): Promise<User | null> {
  if (!token.startsWith(PREFIX)) return null;
  const hash = sha256hex(token);
  const { rows } = await query<User & { stale: boolean }>(
    `SELECT u.id, u.username, u.email, u.display_name,
            (t.last_used_at IS NULL OR t.last_used_at < now() - interval '1 minute') AS stale
       FROM {schema}.api_tokens t JOIN {schema}.users u ON u.id = t.user_id
      WHERE t.token_hash = $1`, [hash]);
  if (!rows[0]) return null;
  const { stale, ...user } = rows[0];
  if (stale) await query('UPDATE {schema}.api_tokens SET last_used_at = now() WHERE token_hash = $1', [hash]);
  return user;
}
