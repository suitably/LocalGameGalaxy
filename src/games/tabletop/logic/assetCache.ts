/**
 * Per-device image cache for imported games — pure part [ID: LOGIC-TABLETOP-ASSET-CACHE]
 *
 * #693, TTS plan D2/D3, ADR-0005 decision 5: remote images of an imported game are copied into
 * this device's IndexedDB (`asset_cache` store, `assetCacheStore.ts`) at import and on open, so
 * a game that loaded once keeps working offline. Nothing is mirrored or uploaded: the game
 * definition keeps the remote `https://` URL, the cache only maps it to a local blob.
 *
 * Fetch order per URL (D2): browser-direct first, then the Cloudflare Worker
 * (`/api/steam/image`, allow-listed hosts), then the companion `/tabletop/proxy-image` when one
 * is configured. A URL that fails on every route is stored as failed. When a host said that the
 * image is gone it is retried after `RETRY_FAILED_AFTER_MS`; a dropped connection, a rate limit or
 * a server error is retried after minutes, then less and less often (#1733).
 */
import type { AssetCacheSummary } from './importTypes';
import type { TabletopGameDefinition } from './types';

export type { AssetCacheSummary };

/**
 * Image hosts the Worker and the companion proxy for hosts without CORS. Mirrors
 * `isProxyImageHost` in `cloudflare/worker.ts` and `PROXY_IMAGE_DOMAINS` in the companion's
 * `routes/workshop.ts` (separate packages, so each keeps its copy; tests pin all three).
 */
export const PROXY_IMAGE_DOMAINS = [
  'steamusercontent.com',
  'steamcommunity.com',
  'steamusercontent-a.akamaihd.net',
  'steamuserimages-a.akamaihd.net',
  'imgur.com',
] as const;

export function isProxyImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return PROXY_IMAGE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

/** A failed URL is tried again after a week (hosts come back, imgur purges do not). */
export const RETRY_FAILED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
/** First retry of a failure that may be over soon; each further one waits six times longer. */
export const RETRY_TRANSIENT_AFTER_MS = 10 * 60 * 1000;
/** Larger downloads are not cached (TTS sheets are ≤ 10k px; 25 MB is generous). */
const MAX_ASSET_BYTES = 25 * 1024 * 1024;

export type CachedAsset =
  | { url: string; status: 'ok'; blob: Blob; host: string; fetchedAt: number }
  | {
      url: string;
      status: 'failed';
      host: string;
      fetchedAt: number;
      reason: string;
      /** How often in a row it failed without a final answer; left out when the image is gone. */
      transientFailures?: number;
    };

type FetchRoute = 'stored' | 'direct' | 'worker' | 'companion';

export interface FetchCandidate {
  via: FetchRoute;
  url: string;
}

export interface ProxyConfig {
  /** Use the Worker route (`/api/steam/image`); false in dev without the Worker. */
  worker: boolean;
  /** Companion base URL and token, when one is active. */
  companion?: { baseUrl: string; token?: string };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase() || 'invalid';
  } catch {
    return 'invalid';
  }
}

const isRemote = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v);

/** Collects the remote image URLs a game renders: widget/state images, faces, sheets, table. */
export function collectGameImageUrls(game: Pick<TabletopGameDefinition, 'widgets' | 'table'>) {
  const urls = new Set<string>();
  const add = (v: unknown) => {
    if (isRemote(v)) urls.add(v);
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const rec = value as Record<string, unknown>;
    add(rec.image);
    add(rec.previewImage);
    if (rec.type === 'image') add(rec.value);
    if (rec.spriteSheet && typeof rec.spriteSheet === 'object') {
      add((rec.spriteSheet as Record<string, unknown>).url);
    }
    for (const child of Object.values(rec)) {
      if (child && typeof child === 'object') visit(child);
    }
  };
  visit(game.widgets);
  add(game.table?.backgroundImageUrl);
  return [...urls];
}

/**
 * Routes to try for one URL, in order (D2): the active companion's stored copy first (images of
 * Workshop games it stores, #702), then direct, the Worker and the companion's proxy.
 */
export function fetchCandidates(url: string, proxy: ProxyConfig): FetchCandidate[] {
  const base = proxy.companion?.baseUrl?.replace(/\/$/, '');
  const token = proxy.companion?.token ? `&token=${encodeURIComponent(proxy.companion.token)}` : '';
  const out: FetchCandidate[] = base
    ? [
        {
          via: 'stored',
          url: `${base}/tabletop/stored-asset?url=${encodeURIComponent(url)}${token}`,
        },
      ]
    : [];
  out.push({ via: 'direct', url });
  if (!isProxyImageHost(hostOf(url))) return out;
  if (proxy.worker)
    out.push({ via: 'worker', url: `/api/steam/image?url=${encodeURIComponent(url)}` });
  if (base) {
    out.push({
      via: 'companion',
      url: `${base}/tabletop/proxy-image?url=${encodeURIComponent(url)}${token}`,
    });
  }
  return out;
}

/** Statuses of the Worker and the companion that are about the image, not about themselves. */
const FINAL_PROXY_STATUSES = [404, 410, 413, 415];

/**
 * Whether an answer settles that the image cannot be had. `status` 200 means the body was no image.
 * The companion's stored copy says nothing about the host, and a deploy without the Worker answers
 * its route with the app's HTML page.
 */
export function isFinalAnswer(via: FetchRoute, status: number): boolean {
  if (via === 'stored') return false;
  if (status === 200) return via !== 'worker';
  if (via !== 'direct') return FINAL_PROXY_STATUSES.includes(status);
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

const retryAfter = (transientFailures: number | undefined): number =>
  transientFailures === undefined
    ? RETRY_FAILED_AFTER_MS
    : Math.min(RETRY_TRANSIENT_AFTER_MS * 6 ** (transientFailures - 1), RETRY_FAILED_AFTER_MS);

/** Whether a URL must be fetched: not cached yet, or failed long enough ago. */
export function needsFetch(entry: CachedAsset | undefined, now: number): boolean {
  if (!entry) return true;
  if (entry.status === 'ok') return false;
  return now - entry.fetchedAt >= retryAfter(entry.transientFailures);
}

/** A response body is cacheable if it is an image (or untyped binary) within the size limit. */
export function isCacheableImage(contentType: string, bytes: number): boolean {
  if (bytes <= 0 || bytes > MAX_ASSET_BYTES) return false;
  const type = contentType.split(';')[0].trim().toLowerCase();
  return type === '' || type.startsWith('image/') || type === 'application/octet-stream';
}

/** Counts cached and failed entries; failed ones grouped by host. */
export function summarizeAssets(entries: readonly CachedAsset[]): AssetCacheSummary {
  const deadHosts: Record<string, number> = {};
  let cached = 0;
  for (const e of entries) {
    if (e.status === 'ok') cached += 1;
    else deadHosts[e.host] = (deadHosts[e.host] ?? 0) + 1;
  }
  return { total: entries.length, cached, failed: entries.length - cached, deadHosts };
}
