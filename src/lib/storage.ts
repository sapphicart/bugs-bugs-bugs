import 'server-only';
// Files in an S3-compatible bucket. The bucket is private: the browser gets files only through this app.
import net from 'node:net';
import { AwsClient } from 'aws4fetch';
import { config, type StorageConfig } from './config';

const TIMEOUT_MS = 30_000;
const RETRY_MS = 25_000;

// Node gives up on a connection after 250 ms when a host has several addresses. A storage service on
// another continent often needs longer, and then every upload fails now and then.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);

export const storageEnabled = () => Boolean(config().storage);

async function send(cfg: StorageConfig, key: string, init: RequestInit): Promise<Response> {
  const client = new AwsClient({
    accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, region: cfg.region, service: 's3',
  });
  const url = `${cfg.endpoint}/${cfg.bucket}/${key}`;
  // Storage services answer 503 when they are busy, or when the account sends many requests, and ask for
  // another try later. A second try is safe: each file has its own name and the same content.
  const end = Date.now() + RETRY_MS;
  for (let attempt = 1; ; attempt++) {
    // Not client.fetch(): it sends a Request object, and Next.js then sends the body without a
    // content-length. Backblaze B2 refuses that (HTTP 411).
    const { headers } = await client.sign(url, init);
    try {
      const r = await fetch(url, { cache: 'no-store', ...init, headers });
      if (Date.now() > end || (r.status < 500 && r.status !== 429)) return r;
      await r.arrayBuffer();
    } catch (err) {
      if (Date.now() > end || init.signal?.aborted) throw err;
    }
    await new Promise((done) => setTimeout(done, Math.min(2000, 200 * 2 ** attempt) * (0.5 + Math.random() / 2)));
  }
}

function storage(): StorageConfig {
  const cfg = config().storage;
  if (!cfg) throw new Error('No file storage is set (S3_* variables)');
  return cfg;
}

// Each schema has its own folder, so development files never mix with production files.
export function newObjectKey(extension: string): string {
  return `${storage().prefix}${config().dbSchema}/${crypto.randomUUID()}.${extension}`;
}

export async function putObject(key: string, data: Uint8Array<ArrayBuffer>, contentType: string): Promise<void> {
  const r = await send(storage(), key, {
    method: 'PUT', body: data, headers: { 'content-type': contentType }, signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await r.arrayBuffer();
  if (!r.ok) throw new Error(`storage: upload failed with HTTP ${r.status}`);
}

// null: the file is not in the bucket. The time limit is for the answer to start, not for the whole download.
export async function getObject(key: string): Promise<Response | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const r = await send(storage(), key, { signal: stop.signal });
    if (r.ok) return r;
    await r.arrayBuffer();
    if (r.status === 404) return null;
    throw new Error(`storage: download failed with HTTP ${r.status}`);
  } finally {
    clearTimeout(timer);
  }
}

// The database rows are already gone, so a failure here only leaves an unused file: log it and continue.
export async function deleteObjects(keys: string[]): Promise<void> {
  const cfg = config().storage;
  if (!keys.length) return;
  if (!cfg) return console.error(`storage: not set, ${keys.length} file(s) not deleted`);
  await Promise.all(keys.map(async (key) => {
    try {
      const r = await send(cfg, key, { method: 'DELETE', signal: AbortSignal.timeout(TIMEOUT_MS) });
      await r.arrayBuffer();
      if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`);
    } catch (err) {
      console.error(`storage: ${key} not deleted:`, err instanceof Error ? err.message : err);
    }
  }));
}
