/**
 * Path-keyed on-disk video cache.
 * Downloads once to file://… so later playback ignores new signed query strings
 * (expo-video useCaching alone keys by full URI → duplicate GETs).
 */

import * as FileSystem from "expo-file-system/legacy";
import { stableMediaCacheKey } from "./imageDimensions";
import { stickySignedMediaUrl } from "./stickySignedUrlCache";
import { markVideoUriWarmed, isVideoUriWarmed } from "./videoUriWarmCache";

const DIR = `${FileSystem.cacheDirectory ?? ""}feed-video-cache/`;
const MAX_BYTES = 512 * 1024 * 1024;
const META = `${DIR}index.json`;

type MetaEntry = { file: string; bytes: number; at: number; complete?: true };
type MetaFile = Record<string, MetaEntry>;

const memory = new Map<string, string>(); // pathKey -> localUri
const inflight = new Map<string, Promise<string>>();
let metadataUpdates = Promise.resolve();

function updateMeta(update: (meta: MetaFile) => Promise<void>): Promise<void> {
  const next = metadataUpdates.then(async () => {
    const meta = await readMeta();
    await update(meta);
    await writeMeta(meta);
  });
  metadataUpdates = next.catch(() => {});
  return next;
}

function hashKey(pathKey: string): string {
  let h = 2166136261;
  for (let i = 0; i < pathKey.length; i++) {
    h ^= pathKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function extFromUri(uri: string): string {
  const path = uri.split("?")[0] ?? uri;
  const m = path.match(/\.(mp4|mov|m4v|webm)$/i);
  return m ? `.${m[1]!.toLowerCase()}` : ".mp4";
}

function localPathFor(pathKey: string, remoteUri: string): string {
  return `${DIR}${hashKey(pathKey)}${extFromUri(remoteUri)}`;
}

async function ensureDir(): Promise<void> {
  if (!FileSystem.cacheDirectory) return;
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  }
}

async function readMeta(): Promise<MetaFile> {
  try {
    const info = await FileSystem.getInfoAsync(META);
    if (!info.exists) return {};
    const raw = await FileSystem.readAsStringAsync(META);
    return JSON.parse(raw) as MetaFile;
  } catch {
    return {};
  }
}

async function writeMeta(meta: MetaFile): Promise<void> {
  await FileSystem.writeAsStringAsync(META, JSON.stringify(meta));
}

async function evictIfNeeded(meta: MetaFile): Promise<MetaFile> {
  let total = Object.values(meta).reduce((s, e) => s + (e.bytes || 0), 0);
  if (total <= MAX_BYTES) return meta;
  const ordered = Object.entries(meta).sort((a, b) => a[1].at - b[1].at);
  for (const [k, e] of ordered) {
    if (total <= MAX_BYTES * 0.8) break;
    try {
      await FileSystem.deleteAsync(e.file, { idempotent: true });
    } catch {
      /* ignore */
    }
    total -= e.bytes || 0;
    delete meta[k];
    memory.delete(k);
  }
  return meta;
}

/** Fast path: memory or existing file — never downloads. */
export async function getLocalVideoUriIfExists(
  remoteUri: string | null | undefined
): Promise<string | null> {
  if (!remoteUri?.trim() || !FileSystem.cacheDirectory) return null;
  const sticky = stickySignedMediaUrl(remoteUri) ?? remoteUri;
  const pathKey = stableMediaCacheKey(sticky);
  if (!pathKey) return null;

  const mem = memory.get(pathKey);
  if (mem) return mem;

  await ensureDir();
  const file = localPathFor(pathKey, sticky);
  try {
    const info = await FileSystem.getInfoAsync(file);
    const entry = (await readMeta())[pathKey];
    if (entry?.complete && entry.file === file && info.exists && !info.isDirectory &&
        info.size === entry.bytes) {
      memory.set(pathKey, file);
      markVideoUriWarmed(pathKey);
      return file;
    }
  } catch {
    /* miss */
  }
  return null;
}

/**
 * Ensure video bytes live under a stable file path. Downloads at most once per object.
 * Returns local file URI when possible, else sticky remote URL.
 */
export async function resolveCachedVideoUri(remoteUri: string): Promise<string> {
  const sticky = stickySignedMediaUrl(remoteUri) ?? remoteUri;
  const pathKey = stableMediaCacheKey(sticky);
  if (!pathKey || !FileSystem.cacheDirectory) return sticky;

  const existing = await getLocalVideoUriIfExists(sticky);
  if (existing) return existing;

  const pending = inflight.get(pathKey);
  if (pending) return pending;

  const job = (async () => {
    await ensureDir();
    const file = localPathFor(pathKey, sticky);
    const partial = `${file}.partial`;
    try {
      // Expo may leave bytes on disk when a transfer is interrupted. Publish
      // the stable playback path only after verifying the complete response.
      await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => undefined);
      const result = await FileSystem.downloadAsync(sticky, partial);
      if (result.status === 200) {
        const sizeInfo = await FileSystem.getInfoAsync(partial);
        const bytes = sizeInfo.exists && !sizeInfo.isDirectory ? sizeInfo.size ?? 0 : 0;
        const headers = Object.fromEntries(Object.entries(result.headers).map(([key, value]) => [key.toLowerCase(), value]));
        const expected = Number(headers["content-length"]);
        if (bytes < 8_192 || (expected > 0 && expected !== bytes) ||
            headers["content-range"] || /^(?:text\/|application\/json)/i.test(headers["content-type"] ?? "")) return sticky;
        await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => undefined);
        await FileSystem.moveAsync({ from: partial, to: file });
        await updateMeta(async (meta) => {
          meta[pathKey] = { file, bytes, at: Date.now(), complete: true };
          await evictIfNeeded(meta);
        });
        memory.set(pathKey, file);
        markVideoUriWarmed(pathKey);
        return file;
      }
    } catch {
      /* fall through */
    } finally {
      await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => undefined);
    }
    return sticky;
  })();

  inflight.set(pathKey, job);
  try {
    return await job;
  } finally {
    inflight.delete(pathKey);
  }
}

export function peekCachedVideoUri(remoteUri: string | null | undefined): string | null {
  if (!remoteUri) return null;
  const sticky = stickySignedMediaUrl(remoteUri) ?? remoteUri;
  const pathKey = stableMediaCacheKey(sticky);
  return pathKey ? memory.get(pathKey) ?? null : null;
}

/** Drop a bad local cache entry so the next resolve re-downloads or uses remote. */
export async function invalidateCachedVideoUri(remoteOrLocal: string): Promise<void> {
  const sticky = stickySignedMediaUrl(remoteOrLocal) ?? remoteOrLocal;
  const pathKey = stableMediaCacheKey(sticky);
  if (!pathKey) return;
  const mem = memory.get(pathKey);
  memory.delete(pathKey);
  try {
    await updateMeta(async (meta) => {
      const file = meta[pathKey]?.file ?? mem ?? localPathFor(pathKey, sticky);
      await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => undefined);
      delete meta[pathKey];
    });
  } catch {
    /* ignore */
  }
}

export function isVideoFileCached(remoteUri: string | null | undefined): boolean {
  if (!remoteUri) return false;
  const sticky = stickySignedMediaUrl(remoteUri) ?? remoteUri;
  const pathKey = stableMediaCacheKey(sticky);
  if (pathKey && memory.has(pathKey)) return true;
  return isVideoUriWarmed(sticky);
}

function isLocalFileUri(uri: string): boolean {
  return uri.startsWith("file://") || (uri.startsWith("/") && !uri.startsWith("//"));
}

/**
 * Warm disk cache for upcoming / visible clips. Safe to call often —
 * downloads at most once per object path.
 */
export function prefetchFeedVideoToDisk(remoteUri: string | null | undefined): void {
  if (!remoteUri?.trim()) return;
  void resolveCachedVideoUri(remoteUri).catch(() => undefined);
}

export { isLocalFileUri };
