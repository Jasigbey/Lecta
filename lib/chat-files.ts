import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Private files (chat attachments, course materials, announcement attachments).
 *
 * The database stores a reference like `storage://<bucket>/<path>`; right before a
 * file is shown or downloaded it is swapped for a short-lived signed URL.
 *
 * Older rows hold permanent public URLs (`…/storage/v1/object/public/<bucket>/<path>`)
 * from when these buckets were public. Those are recognised too and signed, so
 * existing materials and chats keep working now the buckets are private.
 * Anything else (avatars, external links) passes through untouched.
 */
export const PRIVATE_BUCKET = 'chat-files';
export const MATERIALS_BUCKET = 'course-materials';
export const LEGACY_CHAT_BUCKET = 'chat-attachments';
const PRIVATE_BUCKETS = new Set([PRIVATE_BUCKET, MATERIALS_BUCKET, LEGACY_CHAT_BUCKET]);

const SCHEME = 'storage://';
const SIGNED_TTL_SECONDS = 60 * 60;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const PUBLIC_URL_RE = /\/storage\/v1\/object\/public\/([^/]+)\/([^?#]+)/;

const cache = new Map<string, { url: string; expiresAt: number }>();
const inflight = new Map<string, Promise<string>>();

/** Splits a stored file reference into bucket + path, or null if it isn't one of ours. */
export function parseStorageRef(url?: string | null): { bucket: string; path: string } | null {
  if (!url) return null;
  if (url.startsWith(SCHEME)) {
    const rest = url.slice(SCHEME.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) return null;
    return { bucket: rest.slice(0, slash), path: rest.slice(slash + 1) };
  }
  const m = url.match(PUBLIC_URL_RE);
  if (m && PRIVATE_BUCKETS.has(m[1])) {
    let path = m[2];
    try {
      path = decodeURIComponent(path);
    } catch {}
    return { bucket: m[1], path };
  }
  return null;
}

/** True when the URL must be signed before use. */
export function isPrivateRef(url?: string | null): boolean {
  return !!parseStorageRef(url);
}

/** Reference stored in the database for a file in a private bucket. */
export function makeStorageRef(bucket: string, path: string): string {
  return `${SCHEME}${bucket}/${path}`;
}

/** Chat-files reference (kept for existing callers). */
export function makePrivateRef(path: string): string {
  return makeStorageRef(PRIVATE_BUCKET, path);
}

function cachedUrl(ref: string): string | null {
  const hit = cache.get(ref);
  if (hit && hit.expiresAt - REFRESH_MARGIN_MS > Date.now()) return hit.url;
  return null;
}

/** Resolves any stored file reference to a URL that can be fetched right now. */
export async function resolveFileUrl(ref: string): Promise<string> {
  const parsed = parseStorageRef(ref);
  if (!parsed) return ref;
  const hit = cachedUrl(ref);
  if (hit) return hit;
  const pending = inflight.get(ref);
  if (pending) return pending;

  const job = (async () => {
    const { data, error } = await supabase.storage
      .from(parsed.bucket)
      .createSignedUrl(parsed.path, SIGNED_TTL_SECONDS);
    if (error || !data?.signedUrl) throw error ?? new Error('Could not open this file.');
    cache.set(ref, { url: data.signedUrl, expiresAt: Date.now() + SIGNED_TTL_SECONDS * 1000 });
    return data.signedUrl;
  })();
  inflight.set(ref, job);
  try {
    return await job;
  } finally {
    inflight.delete(ref);
  }
}

/** Old name, same behaviour. */
export const resolveChatFileUrl = resolveFileUrl;

/**
 * React hook: resolves many refs at once. Plain URLs and already-cached refs are returned
 * synchronously (no flash); refs that still need signing are `null` until ready.
 */
export function useResolvedUrls(refs: string[]): (string | null)[] {
  const key = refs.join('\n');
  const [, force] = useState(0);

  const out = refs.map((r) => (isPrivateRef(r) ? cachedUrl(r) : r));

  useEffect(() => {
    let alive = true;
    const missing = refs.filter((r) => isPrivateRef(r) && !cachedUrl(r));
    if (missing.length === 0) return;
    Promise.all(missing.map((r) => resolveFileUrl(r).catch(() => null))).then(() => {
      if (alive) force((n) => n + 1);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return out;
}

/** Single-file version of useResolvedUrls. */
export function useResolvedUrl(ref?: string | null): string | null {
  const [url] = useResolvedUrls(ref ? [ref] : []);
  return ref ? url ?? null : null;
}
