import 'server-only';
import { query, transaction } from './db';
import { attachImages, parseImageIds } from './images';
import { deleteObjects } from './storage';
import {
  MAX_IMAGES, PRIORITIES, STATUSES, TYPES,
  type BugType, type Priority, type Status,
} from './constants';

// ---------- types ----------

export interface User { id: number; username: string; email: string | null; display_name: string | null }
export interface UserRef { id: number; username: string; display_name: string | null }
export interface Project {
  id: number; name: string; description: string; created_at: string;
  created_by: UserRef; open_count: number; bug_count: number;
}
export interface Bug {
  id: number; project_id: number; project_name: string; title: string; description: string;
  type: BugType; status: Status; priority: Priority; created_at: string; updated_at: string;
  reporter: UserRef; assignee: UserRef | null; comment_count: number;
}
// images: ids for /api/images/:id
export interface Comment { id: number; body: string; created_at: string; author: UserRef; images: number[] }
export interface BugDetail extends Bug { images: number[]; comments: Comment[] }
export interface Dashboard {
  status: Record<Status, number>;
  open_by_priority: Record<Priority, number>;
  open_by_type: Record<BugType, number>;
  assigned_to_me: Bug[];
  recent: Bug[];
}

// ---------- errors and input checks ----------

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const bad = (msg: string) => new HttpError(400, msg);
const notFound = (what: string) => new HttpError(404, `${what} not found`);

export function parseId(v: unknown, what = 'id'): number {
  const s = String(v ?? '');
  if (!/^[1-9][0-9]{0,15}$/.test(s)) throw bad(`Invalid ${what}`);
  return Number(s);
}

function text(v: unknown, field: string, max: number, required: boolean): string | undefined {
  if (v === undefined || v === null) {
    if (required) throw bad(`${field} is required`);
    return undefined;
  }
  if (typeof v !== 'string') throw bad(`${field} must be text`);
  const s = v.trim();
  if (required && !s) throw bad(`${field} is required`);
  if (s.length > max) throw bad(`${field} is longer than ${max} characters`);
  return s;
}

function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw bad(`${field} must be one of: ${allowed.join(', ')}`);
  }
  return v as T;
}

export function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Expected a JSON object');
  return body as Record<string, unknown>;
}

// Any user can assign a bug to any user. null: nobody.
function assigneeId(v: unknown): number | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number') throw bad('assignee_id must be a user id or null');
  return parseId(v, 'assignee_id');
}

function unknownAssignee(err: unknown): never {
  const e = err as { code?: string; constraint?: string } | null;
  if (e?.code === '23503' && e.constraint === 'bugs_assignee_id_fkey') {
    throw bad('The assignee is not a user of the bug tracker');
  }
  throw err;
}

function uniqueViolation(err: unknown, message: string): never {
  if (err && typeof err === 'object' && (err as { code?: string }).code === '23505') {
    throw new HttpError(409, message);
  }
  throw err;
}

// ---------- SQL fragments ----------

const USER_JSON = (a: string) =>
  `CASE WHEN ${a}.id IS NULL THEN NULL ELSE json_build_object(
     'id', ${a}.id, 'username', ${a}.username, 'display_name', ${a}.display_name) END`;

const BUG_SELECT = `
  SELECT b.id, b.project_id, p.name AS project_name, b.title, b.description, b.type, b.status, b.priority,
         b.created_at, b.updated_at,
         ${USER_JSON('r')} AS reporter, ${USER_JSON('a')} AS assignee,
         (SELECT count(*) FROM {schema}.comments c WHERE c.bug_id = b.id) AS comment_count
    FROM {schema}.bugs b
    JOIN {schema}.projects p ON p.id = b.project_id
    JOIN {schema}.users r ON r.id = b.reporter_id
    LEFT JOIN {schema}.users a ON a.id = b.assignee_id`;

const BUG_ORDER = `
  ORDER BY array_position(ARRAY['open','in_progress','resolved','closed'], b.status),
           array_position(ARRAY['critical','high','medium','low'], b.priority),
           b.updated_at DESC, b.id DESC`;

const PROJECT_SELECT = `
  SELECT p.id, p.name, p.description, p.created_at, ${USER_JSON('u')} AS created_by,
         count(b.id) FILTER (WHERE b.status IN ('open', 'in_progress')) AS open_count,
         count(b.id) AS bug_count
    FROM {schema}.projects p
    JOIN {schema}.users u ON u.id = p.created_by
    LEFT JOIN {schema}.bugs b ON b.project_id = p.id`;
const PROJECT_GROUP = ' GROUP BY p.id, u.id';

// ---------- users ----------

function clean(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

export async function upsertUser(input: { username: unknown; email?: unknown; displayName?: unknown }): Promise<User | null> {
  const username = clean(input.username, 150);
  if (!username) return null;
  const email = clean(input.email, 320);
  const displayName = clean(input.displayName, 200);
  // Writes only when something changed or last_seen_at is old, so header mode
  // does not write a row on every request.
  const { rows } = await query<User>(
    `INSERT INTO {schema}.users (username, email, display_name) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO UPDATE
       SET email = COALESCE(EXCLUDED.email, users.email),
           display_name = COALESCE(EXCLUDED.display_name, users.display_name),
           last_seen_at = now()
     WHERE users.email IS DISTINCT FROM COALESCE(EXCLUDED.email, users.email)
        OR users.display_name IS DISTINCT FROM COALESCE(EXCLUDED.display_name, users.display_name)
        OR users.last_seen_at < now() - interval '5 minutes'
     RETURNING id, username, email, display_name`,
    [username, email, displayName],
  );
  if (rows[0]) return rows[0];
  const r = await query<User>('SELECT id, username, email, display_name FROM {schema}.users WHERE username = $1', [username]);
  return r.rows[0] ?? null;
}

export async function listUsers(): Promise<UserRef[]> {
  const { rows } = await query<UserRef>(
    'SELECT id, username, display_name FROM {schema}.users ORDER BY lower(coalesce(display_name, username))');
  return rows;
}

// ---------- dashboard ----------

export async function dashboard(user: User): Promise<Dashboard> {
  const [byStatus, byPriority, byType, mine, recent] = await Promise.all([
    query<{ status: Status; n: number }>('SELECT status, count(*) AS n FROM {schema}.bugs GROUP BY status'),
    query<{ priority: Priority; n: number }>(
      `SELECT priority, count(*) AS n FROM {schema}.bugs WHERE status IN ('open', 'in_progress') GROUP BY priority`),
    query<{ type: BugType; n: number }>(
      `SELECT type, count(*) AS n FROM {schema}.bugs WHERE status IN ('open', 'in_progress') GROUP BY type`),
    query<Bug>(`${BUG_SELECT} WHERE b.assignee_id = $1 AND b.status IN ('open', 'in_progress') ${BUG_ORDER} LIMIT 50`,
      [user.id]),
    query<Bug>(`${BUG_SELECT} ORDER BY b.updated_at DESC, b.id DESC LIMIT 10`),
  ]);
  const status = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const r of byStatus.rows) status[r.status] = r.n;
  const prio = Object.fromEntries(PRIORITIES.map((p) => [p, 0])) as Record<Priority, number>;
  for (const r of byPriority.rows) prio[r.priority] = r.n;
  const types = Object.fromEntries(TYPES.map((t) => [t, 0])) as Record<BugType, number>;
  for (const r of byType.rows) types[r.type] = r.n;
  return { status, open_by_priority: prio, open_by_type: types, assigned_to_me: mine.rows, recent: recent.rows };
}

export async function sidebarStats() {
  const { rows } = await query<{ status: Status; priority: Priority; type: BugType; n: number }>(
    'SELECT status, priority, type, count(*) AS n FROM {schema}.bugs GROUP BY status, priority, type');
  const priority = Object.fromEntries(PRIORITIES.map((p) => [p, 0])) as Record<Priority, number>;
  const type = Object.fromEntries(TYPES.map((t) => [t, 0])) as Record<BugType, number>;
  let total = 0;
  let pending = 0;
  for (const r of rows) {
    total += r.n;
    if (r.status === 'open' || r.status === 'in_progress') {
      pending += r.n;
      priority[r.priority] += r.n;
      type[r.type] += r.n;
    }
  }
  return { total, pending, resolved: total - pending, priority, type };
}

// ---------- projects ----------

export async function listProjects(): Promise<Project[]> {
  const { rows } = await query<Project>(`${PROJECT_SELECT}${PROJECT_GROUP} ORDER BY lower(p.name)`);
  return rows;
}

export async function getProject(id: number): Promise<Project> {
  const { rows } = await query<Project>(`${PROJECT_SELECT} WHERE p.id = $1${PROJECT_GROUP}`, [id]);
  if (!rows[0]) throw notFound('Project');
  return rows[0];
}

export async function createProject(user: User, body: unknown): Promise<Project> {
  const b = asObject(body);
  const name = text(b.name, 'name', 100, true)!;
  const description = text(b.description, 'description', 5000, false) ?? '';
  const { rows } = await query<{ id: number }>(
    'INSERT INTO {schema}.projects (name, description, created_by) VALUES ($1, $2, $3) RETURNING id',
    [name, description, user.id],
  ).catch((e) => uniqueViolation(e, 'A project with this name already exists'));
  return getProject(rows[0].id);
}

export async function updateProject(id: number, body: unknown): Promise<Project> {
  const b = asObject(body);
  const sets: string[] = [];
  const vals: unknown[] = [];
  const add = (col: string, v: unknown) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  if (b.name !== undefined) add('name', text(b.name, 'name', 100, true));
  if (b.description !== undefined) add('description', text(b.description, 'description', 5000, false) ?? '');
  if (!sets.length) throw bad('Nothing to change');
  vals.push(id);
  const { rowCount } = await query(`UPDATE {schema}.projects SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals)
    .catch((e) => uniqueViolation(e, 'A project with this name already exists'));
  if (!rowCount) throw notFound('Project');
  return getProject(id);
}

// ---------- bugs ----------

export interface BugFilters {
  project?: number;
  status?: Status[];
  priority?: Priority[];
  type?: BugType[];
  assignee?: 'me' | 'none' | number;
  q?: string;
}

type Getter = (key: string) => string | undefined;

function list<T extends string>(v: string | undefined, field: string, allowed: readonly T[]): T[] | undefined {
  if (v === undefined || v === '') return undefined;
  return v.split(',').map((x) => oneOf(x, field, allowed)!);
}

// Reads filters from URL query values. Unknown values give a 400 error.
export function parseBugFilters(get: Getter): BugFilters {
  const f: BugFilters = {};
  const project = get('project');
  if (project !== undefined && project !== '') f.project = parseId(project, 'project');
  f.status = list(get('status'), 'status', STATUSES);
  f.priority = list(get('priority'), 'priority', PRIORITIES);
  f.type = list(get('type'), 'type', TYPES);
  const a = get('assignee');
  if (a === 'me' || a === 'none') f.assignee = a;
  else if (a !== undefined && a !== '') f.assignee = parseId(a, 'assignee');
  const q = get('q')?.trim();
  if (q) f.q = q.slice(0, 200);
  return f;
}

// For page searchParams: the first value of a repeated key.
export function getterFromSearchParams(sp: Record<string, string | string[] | undefined>): Getter {
  return (k) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
}

export const BUG_LIST_LIMIT = 500;

export async function listBugs(user: User, f: BugFilters): Promise<Bug[]> {
  const where: string[] = [];
  const vals: unknown[] = [];
  const p = (v: unknown) => { vals.push(v); return `$${vals.length}`; };
  if (f.project !== undefined) where.push(`b.project_id = ${p(f.project)}`);
  if (f.status) where.push(`b.status = ANY(${p(f.status)})`);
  if (f.priority) where.push(`b.priority = ANY(${p(f.priority)})`);
  if (f.type) where.push(`b.type = ANY(${p(f.type)})`);
  if (f.assignee === 'me') where.push(`b.assignee_id = ${p(user.id)}`);
  else if (f.assignee === 'none') where.push('b.assignee_id IS NULL');
  else if (typeof f.assignee === 'number') where.push(`b.assignee_id = ${p(f.assignee)}`);
  if (f.q) {
    const like = p(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`(b.title ILIKE ${like} OR b.description ILIKE ${like})`);
  }
  const { rows } = await query<Bug>(
    `${BUG_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ${BUG_ORDER} LIMIT ${BUG_LIST_LIMIT}`, vals);
  return rows;
}

export async function getBug(id: number): Promise<Bug> {
  const { rows } = await query<Bug>(`${BUG_SELECT} WHERE b.id = $1`, [id]);
  if (!rows[0]) throw notFound('Bug');
  return rows[0];
}

export async function getBugDetail(id: number): Promise<BugDetail> {
  const bug = await getBug(id);
  const [comments, images] = await Promise.all([
    query<Omit<Comment, 'images'>>(
      `SELECT c.id, c.body, c.created_at, ${USER_JSON('u')} AS author
         FROM {schema}.comments c JOIN {schema}.users u ON u.id = c.author_id
        WHERE c.bug_id = $1 ORDER BY c.created_at, c.id`, [id]),
    query<{ id: number; comment_id: number | null }>(
      'SELECT id, comment_id FROM {schema}.images WHERE bug_id = $1 ORDER BY id', [id]),
  ]);
  const imagesOf = (commentId: number | null) => images.rows.filter((i) => i.comment_id === commentId).map((i) => i.id);
  return { ...bug, images: imagesOf(null), comments: comments.rows.map((c) => ({ ...c, images: imagesOf(c.id) })) };
}

export async function createBug(user: User, projectId: number, body: unknown): Promise<Bug> {
  const b = asObject(body);
  const title = text(b.title, 'title', 200, true)!;
  const description = text(b.description, 'description', 20000, false) ?? '';
  const type = oneOf(b.type, 'type', TYPES) ?? 'bug';
  const status = oneOf(b.status, 'status', STATUSES) ?? 'open';
  const priority = oneOf(b.priority, 'priority', PRIORITIES) ?? 'medium';
  const assignee = assigneeId(b.assignee_id);
  const images = parseImageIds(b.image_ids, 'image_ids');
  const id = await transaction(async (q) => {
    const { rows } = await q<{ id: number }>(
      `INSERT INTO {schema}.bugs (project_id, title, description, type, status, priority, reporter_id, assignee_id)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8 WHERE EXISTS (SELECT 1 FROM {schema}.projects WHERE id = $1)
       RETURNING id`,
      [projectId, title, description, type, status, priority, user.id, assignee]);
    if (!rows[0]) throw notFound('Project');
    await attachImages(q, user, images, rows[0].id, null);
    return rows[0].id;
  }).catch(unknownAssignee);
  return getBug(id);
}

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'when', 'not', 'does', 'are', 'was', 'has', 'have']);
const titleWords = (s: string) =>
  new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !STOP_WORDS.has(w)));

// Unfinished bugs of a project whose title shares most of its words with this title.
export async function similarBugs(projectId: number, title: string): Promise<Bug[]> {
  const { rows } = await query<Bug>(
    `${BUG_SELECT} WHERE b.project_id = $1 AND b.status IN ('open', 'in_progress') ${BUG_ORDER}`, [projectId]);
  const same = title.trim().toLowerCase();
  const want = titleWords(title);
  return rows
    .map((bug) => {
      if (bug.title.toLowerCase() === same) return { bug, score: 1 };
      const have = titleWords(bug.title);
      const shared = [...want].filter((w) => have.has(w)).length;
      return { bug, score: shared < 2 ? 0 : shared / (want.size + have.size - shared) };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.bug);
}

export async function updateBug(user: User, id: number, body: unknown): Promise<Bug> {
  const b = asObject(body);
  const sets: string[] = [];
  const vals: unknown[] = [];
  const add = (col: string, v: unknown) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  if (b.title !== undefined) add('title', text(b.title, 'title', 200, true));
  if (b.description !== undefined) add('description', text(b.description, 'description', 20000, false) ?? '');
  if (b.type !== undefined) add('type', oneOf(b.type, 'type', TYPES));
  if (b.status !== undefined) add('status', oneOf(b.status, 'status', STATUSES));
  if (b.priority !== undefined) add('priority', oneOf(b.priority, 'priority', PRIORITIES));
  if (b.assignee_id !== undefined) add('assignee_id', assigneeId(b.assignee_id));
  // Images of the description. Two lists of changes, so that two people who edit at once keep each other's images.
  const addImages = parseImageIds(b.add_image_ids, 'add_image_ids');
  const removeImages = parseImageIds(b.remove_image_ids, 'remove_image_ids');
  if (!sets.length && !addImages.length && !removeImages.length) throw bad('Nothing to change');
  vals.push(id);
  const removed = await transaction(async (q) => {
    const { rowCount } = await q(
      `UPDATE {schema}.bugs SET ${[...sets, 'updated_at = now()'].join(', ')} WHERE id = $${vals.length}`, vals);
    if (!rowCount) throw notFound('Bug');
    const gone = removeImages.length ? await q<{ object_key: string }>(
      `DELETE FROM {schema}.images WHERE id = ANY($1::bigint[]) AND bug_id = $2 AND comment_id IS NULL
       RETURNING object_key`, [removeImages, id]) : null;
    if (addImages.length) {
      await attachImages(q, user, addImages, id, null);
      const { rows } = await q<{ n: number }>(
        'SELECT count(*) AS n FROM {schema}.images WHERE bug_id = $1 AND comment_id IS NULL', [id]);
      if (rows[0].n > MAX_IMAGES) throw bad(`At most ${MAX_IMAGES} images are allowed`);
    }
    return gone?.rows.map((r) => r.object_key) ?? [];
  }).catch(unknownAssignee);
  await deleteObjects(removed);
  return getBug(id);
}

export const assignToMe = (user: User, id: number) => updateBug(user, id, { assignee_id: user.id });
export const unassign = (user: User, id: number) => updateBug(user, id, { assignee_id: null });

// ---------- comments ----------

export async function addComment(user: User, bugId: number, body: unknown): Promise<Comment> {
  const b = asObject(body);
  const images = parseImageIds(b.image_ids, 'image_ids');
  // An image alone is enough; without one, the text is necessary.
  const textBody = text(b.body, 'body', 10000, !images.length) ?? '';
  return transaction(async (q) => {
    const ins = await q<{ id: number; body: string; created_at: string }>(
      `INSERT INTO {schema}.comments (bug_id, author_id, body)
       SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM {schema}.bugs WHERE id = $1)
       RETURNING id, body, created_at`, [bugId, user.id, textBody]);
    if (!ins.rows[0]) throw notFound('Bug');
    await attachImages(q, user, images, bugId, ins.rows[0].id);
    await q('UPDATE {schema}.bugs SET updated_at = now() WHERE id = $1', [bugId]);
    return {
      ...ins.rows[0],
      images: images.sort((x, y) => x - y),
      author: { id: user.id, username: user.username, display_name: user.display_name },
    };
  });
}

export async function deleteComment(user: User, id: number): Promise<void> {
  const { rows } = await query<{ author_id: number }>('SELECT author_id FROM {schema}.comments WHERE id = $1', [id]);
  if (!rows[0]) throw notFound('Comment');
  if (rows[0].author_id !== user.id) throw new HttpError(403, 'Only the author can delete this comment');
  const keys = await transaction(async (q) => {
    const images = await q<{ object_key: string }>(
      'DELETE FROM {schema}.images WHERE comment_id = $1 RETURNING object_key', [id]);
    await q('DELETE FROM {schema}.comments WHERE id = $1', [id]);
    return images.rows.map((r) => r.object_key);
  });
  await deleteObjects(keys);
}
