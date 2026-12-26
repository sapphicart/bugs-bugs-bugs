import 'server-only';
// Images on issue descriptions (comment_id is null) and on comments.
// The browser uploads an image first; it belongs to nothing (bug_id is null) until the issue or comment is saved.
import { query, type Query } from './db';
import { HttpError, parseId, type User } from './service';
import { MAX_IMAGES, type ImageType } from './constants';
import { deleteObjects, getObject, newObjectKey, putObject, storageEnabled } from './storage';

const EXTENSION: Record<ImageType, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
};

// The type comes from the first bytes of the file, not from what the browser says.
function imageType(d: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...d.subarray(from, to));
  if (d[0] === 0x89 && ascii(1, 8) === 'PNG\r\n\x1a\n') return 'image/png';
  if (d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function saveImage(user: User, data: Uint8Array<ArrayBuffer>): Promise<{ id: number }> {
  if (!storageEnabled()) throw new HttpError(503, 'Image storage is not set up on this server');
  const type = imageType(data);
  if (!type) throw new HttpError(415, 'Only PNG, JPEG, GIF and WebP images are allowed');
  // The row comes first: if the server stops during the upload, the clean-up below still finds the file.
  const key = newObjectKey(EXTENSION[type]);
  const { rows } = await query<{ id: number }>(
    `INSERT INTO {schema}.images (uploader_id, object_key, content_type, size) VALUES ($1, $2, $3, $4) RETURNING id`,
    [user.id, key, type, data.byteLength]);
  try {
    await putObject(key, data, type);
  } catch (err) {
    console.error(err);
    await query('DELETE FROM {schema}.images WHERE id = $1', [rows[0].id]);
    throw new HttpError(502, 'The image could not be stored. Try again.');
  }
  void removeAbandoned();
  return { id: rows[0].id };
}

// Uploads that no issue or comment used within a day.
async function removeAbandoned(): Promise<void> {
  try {
    const { rows } = await query<{ object_key: string }>(
      `DELETE FROM {schema}.images WHERE bug_id IS NULL AND created_at < now() - interval '1 day' RETURNING object_key`);
    await deleteObjects(rows.map((r) => r.object_key));
  } catch (err) {
    console.error('abandoned images not removed:', err);
  }
}

// Every signed-in user can see the images of saved issues. Before that, only the uploader can.
export async function openImage(user: User, id: number) {
  const { rows } = await query<{ object_key: string; content_type: ImageType; size: number }>(
    `SELECT object_key, content_type, size FROM {schema}.images
      WHERE id = $1 AND (bug_id IS NOT NULL OR uploader_id = $2)`, [id, user.id]);
  const file = rows[0] && await getObject(rows[0].object_key);
  if (!file) throw new HttpError(404, 'Image not found');
  return { body: file.body, type: rows[0].content_type, size: rows[0].size, name: `image-${id}.${EXTENSION[rows[0].content_type]}` };
}

// Takes back an upload that is not on an issue or comment yet.
export async function discardImage(user: User, id: number): Promise<void> {
  const { rows } = await query<{ object_key: string }>(
    'DELETE FROM {schema}.images WHERE id = $1 AND uploader_id = $2 AND bug_id IS NULL RETURNING object_key', [id, user.id]);
  if (!rows[0]) throw new HttpError(404, 'Image not found');
  await deleteObjects([rows[0].object_key]);
}

export function parseImageIds(v: unknown, field: string): number[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new HttpError(400, `${field} must be a list of image ids`);
  const ids = [...new Set(v.map((x) => parseId(x, field)))];
  if (ids.length > MAX_IMAGES) throw new HttpError(400, `At most ${MAX_IMAGES} images are allowed`);
  return ids;
}

export async function attachImages(q: Query, user: User, ids: number[], bugId: number, commentId: number | null): Promise<void> {
  if (!ids.length) return;
  const { rowCount } = await q(
    `UPDATE {schema}.images SET bug_id = $2, comment_id = $3
      WHERE id = ANY($1::bigint[]) AND uploader_id = $4 AND bug_id IS NULL`, [ids, bugId, commentId, user.id]);
  if (rowCount !== ids.length) throw new HttpError(400, 'An image is no longer available. Remove it and add it again.');
}
