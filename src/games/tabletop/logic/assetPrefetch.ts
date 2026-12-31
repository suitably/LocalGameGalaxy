/**
 * Fills the per-device image cache for a list of URLs [ID: LOGIC-TABLETOP-ASSET-PREFETCH]
 *
 * Store and fetch are injected so the routing (direct → Worker → companion), the retry rule and
 * the summary are testable without IndexedDB or network (#693).
 */
import {
  fetchWhole,
  isTimeout,
  RELAYED_LIMIT_MS,
  SILENCE_LIMIT_MS,
} from '../../../lib/companion/companionRequest';
import {
  fetchCandidates,
  hostOf,
  isCacheableImage,
  isFinalAnswer,
  needsFetch,
  summarizeAssets,
  type AssetCacheSummary,
  type CachedAsset,
  type FetchCandidate,
  type ProxyConfig,
} from './assetCache';

export interface AssetStore {
  get: (url: string) => Promise<CachedAsset | undefined>;
  put: (entry: CachedAsset) => Promise<void>;
}

type AssetFetch = (url: string, via: FetchCandidate['via']) => Promise<Response>;

export interface CacheAssetsOptions {
  store: AssetStore;
  proxy: ProxyConfig;
  fetcher?: AssetFetch;
  now?: () => number;
  concurrency?: number;
  /** Called after each URL with the number done so far. */
  onProgress?: (done: number, total: number) => void;
  /** Called for each newly cached blob (lets an open table show it at once). */
  onCached?: (url: string, blob: Blob) => void;
}

/** The Worker and the companion's proxy first load the image themselves. */
const fetchImage: AssetFetch = (url, via) =>
  fetchWhole(url, {
    timeoutMs: via === 'worker' || via === 'companion' ? RELAYED_LIMIT_MS : SILENCE_LIMIT_MS,
  });

const asksCompanion = (via: FetchCandidate['via']) => via === 'stored' || via === 'companion';

/** `proxy` loses its companion once that stayed silent: not every image waits for it (#2290). */
async function download(
  url: string,
  proxy: ProxyConfig,
  fetcher: AssetFetch,
): Promise<{ blob: Blob } | { reason: string; final: boolean }> {
  let reason = 'unreachable';
  let final = false;
  for (const candidate of fetchCandidates(url, proxy)) {
    if (asksCompanion(candidate.via) && !proxy.companion) continue;
    try {
      const res = await fetcher(candidate.url, candidate.via);
      if (!res.ok) {
        reason = `${candidate.via}: HTTP ${res.status}`;
        final ||= isFinalAnswer(candidate.via, res.status);
        continue;
      }
      const blob = await res.blob();
      const type = res.headers.get('Content-Type') ?? blob.type;
      if (!isCacheableImage(type, blob.size)) {
        reason = `${candidate.via}: not an image`;
        final ||= isFinalAnswer(candidate.via, 200);
        continue;
      }
      return { blob };
    } catch (e) {
      reason = `${candidate.via}: network`;
      if (asksCompanion(candidate.via) && isTimeout(e)) delete proxy.companion;
    }
  }
  return { reason, final };
}

/** Caches every URL that is not cached yet (or failed long ago); returns the summary. */
export async function cacheAssets(
  urls: readonly string[],
  opts: CacheAssetsOptions,
): Promise<AssetCacheSummary> {
  const { store, fetcher = fetchImage, now = Date.now, concurrency = 4 } = opts;
  const proxy = { ...opts.proxy };
  const unique = [...new Set(urls)];
  const results: CachedAsset[] = [];
  let next = 0;
  let done = 0;

  const one = async (url: string) => {
    const existing = await store.get(url).catch(() => undefined);
    if (existing && !needsFetch(existing, now())) {
      results.push(existing);
      return;
    }
    const got = await download(url, proxy, fetcher);
    const base = { url, host: hostOf(url), fetchedAt: now() };
    const before = existing?.status === 'failed' ? (existing.transientFailures ?? 0) : 0;
    const entry: CachedAsset =
      'blob' in got
        ? { ...base, status: 'ok', blob: got.blob }
        : {
            ...base,
            status: 'failed',
            reason: got.reason,
            ...(got.final ? {} : { transientFailures: before + 1 }),
          };
    await store.put(entry).catch(() => undefined);
    if (entry.status === 'ok') opts.onCached?.(url, entry.blob);
    results.push(entry);
  };

  const worker = async () => {
    while (next < unique.length) {
      const url = unique[next++];
      await one(url);
      done += 1;
      opts.onProgress?.(done, unique.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, unique.length) }, worker));
  return summarizeAssets(results);
}
