// Cloudflare R2 through its S3 API: the browser uploads and downloads with short-lived signed URLs,
// so file bytes never pass through the app. Keys come from file_begin_upload (no user text in them).
import { AwsClient } from 'aws4fetch';

export type R2Config = { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };

export function r2ConfigFromEnv(env: Record<string, string | undefined> = process.env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID, accessKeyId = env.R2_ACCESS_KEY_ID, secretAccessKey = env.R2_SECRET_ACCESS_KEY, bucket = env.R2_BUCKET;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  if (!/^[a-f0-9]{32}$/i.test(accountId) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

const KEY = /^org\/[0-9a-f-]{36}\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/;
export const UPLOAD_TTL = 600, DOWNLOAD_TTL = 300;

function objectUrl(c: R2Config, key: string): URL {
  if (!KEY.test(key)) throw new Error('Invalid object key.');
  return new URL(`https://${c.accountId}.r2.cloudflarestorage.com/${c.bucket}/${key}`);
}
const client = (c: R2Config) => new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: 's3', region: 'auto' });

// Inline only for raster images; everything else downloads, so a stored HTML/PDF can never run on our origin.
export const INLINE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export function contentDisposition(name: string, contentType: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${INLINE_TYPES.has(contentType) ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

async function presign(c: R2Config, method: 'PUT' | 'GET', key: string, ttl: number, query: Record<string, string> = {}, headers: Record<string, string> = {}): Promise<string> {
  const url = objectUrl(c, key);
  url.searchParams.set('X-Amz-Expires', String(ttl));
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const signed = await client(c).sign(new Request(url, { method, headers }), { aws: { signQuery: true, allHeaders: true } });
  return signed.url;
}

// The content type is part of the signature: the upload must send exactly this Content-Type header.
export const presignUpload = (c: R2Config, key: string, contentType: string) => presign(c, 'PUT', key, UPLOAD_TTL, {}, { 'content-type': contentType });

export const presignDownload = (c: R2Config, key: string, name: string, contentType: string) =>
  presign(c, 'GET', key, DOWNLOAD_TTL, { 'response-content-disposition': contentDisposition(name, contentType), 'response-content-type': contentType, 'response-cache-control': 'private, no-store' });

export async function headObject(c: R2Config, key: string, fetchImpl: typeof fetch = fetch): Promise<{ size: number; contentType: string } | null> {
  const res = await fetchImpl(await client(c).sign(objectUrl(c, key).toString(), { method: 'HEAD' }));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 HEAD failed (${res.status}).`);
  return { size: Number(res.headers.get('content-length') ?? -1), contentType: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() };
}

export async function deleteObject(c: R2Config, key: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const res = await fetchImpl(await client(c).sign(objectUrl(c, key).toString(), { method: 'DELETE' }));
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE failed (${res.status}).`);
}
