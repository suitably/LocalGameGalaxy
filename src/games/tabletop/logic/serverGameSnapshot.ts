/**
 * Self-contained copy of a game for the companion server [ID: GAME-TABLETOP-SERVER-SNAPSHOT]
 *
 * Loaded games point at images that only work on this device or carry a token: `blob:` URLs
 * from a local folder (imports before #1767), `/tabletop/media?…&token=` from the server's asset folders and
 * `/tabletop/proxy-image?url=…&token=`. Before a save these become data URLs (or the original
 * remote URL), so the stored game.json works for every device and never contains a token.
 * Remote `https://` images (TTS imports) stay remote: each device keeps its own copy in the
 * per-device cache (`assetCache.ts`, #693) instead of the companion redistributing them.
 * A copy of an imported third-party game is marked `companionPrivate` (TTS plan D4): the
 * companion keeps it private to that server and the app never exports it as a file.
 * An image that no longer exists does not stop the save (#2268): this device's cached copy is stored
 * if there is one, otherwise the image is left out and named. A file of the server keeps its address
 * without the token, so it shows again once the file is back (`replaceMediaUrls`), and each further
 * save asks for it again.
 */
import { getHelperToken } from '../../../lib/companion/companionSettings';
import { fetchWhole } from '../../../lib/companion/companionRequest';
import { getCachedBlobs } from './assetCacheStore';
import type { TabletopGameDefinition } from './types';
import { isThirdPartyImport } from './shareRules';
import { TabletopError } from './tabletopErrors';

export type AssetFetcher = (url: string) => Promise<Blob>;

export interface PreparedGame {
  game: TabletopGameDefinition;
  /** One entry per image left out: its file name or the label of its piece; '' without either. */
  missingImages: string[];
}

const mediaPath = (url: string) => new URL(url).searchParams.get('path') ?? '';
const fileName = (path: string) => path.split(/[\\/]/).pop() ?? '';

/** `/tabletop/media` says 403 for a file that is gone; a wrong key is a 401. */
const GONE = ['403', '404', '410'];

/** The copy this device still shows; the save may be about to remove the game that refers to it. */
const cachedCopy = async (url: string): Promise<Blob | undefined> => {
  try {
    return (await getCachedBlobs([url])).get(url);
  } catch {
    return undefined;
  }
};

const defaultFetcher: AssetFetcher = async (url) => {
  const res = await fetchWhole(url);
  if (!res.ok) {
    const cached = GONE.includes(String(res.status)) ? await cachedCopy(url) : undefined;
    if (cached) return cached;
    throw new TabletopError('image_http', String(res.status), fileName(mediaPath(url)));
  }
  return res.blob();
};

/** Below the browser's six connections per server: a request that waits for one looks unanswered. */
const PARALLEL_IMAGES = 4;

/** Runs at most `PARALLEL_IMAGES` tasks at a time, the others in turn. */
function imageTurns() {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running < PARALLEL_IMAGES) running += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

/** What a string value becomes on the server copy; null keeps it as it is. */
export function classifyAssetUrl(value: string, serverBase: string): 'inline' | 'unproxy' | null {
  if (value.startsWith('blob:')) return 'inline';
  if (!serverBase) return null;
  if (value.startsWith(`${serverBase}/tabletop/media?`)) return 'inline';
  if (value.startsWith(`${serverBase}/tabletop/proxy-image?`)) return 'unproxy';
  return null;
}

export async function prepareGameForServer(
  game: TabletopGameDefinition,
  serverBaseUrl: string,
  fetchAsset: AssetFetcher = defaultFetcher,
): Promise<PreparedGame> {
  const base = serverBaseUrl.replace(/\/$/, '');
  const inlined = new Map<string, Promise<string>>();
  const missingImages: string[] = [];
  const inTurn = imageTurns();
  /** Why the save stops; the images still waiting are then not asked for. */
  let refusal: unknown = null;

  /** The image as a data URL, or what stands in for one that no longer exists. */
  const inline = async (url: string, label: string): Promise<string> => {
    const isBlob = url.startsWith('blob:');
    const withoutToken = isBlob
      ? ''
      : `${base}/tabletop/media?path=${encodeURIComponent(mediaPath(url))}&token=`;
    // an earlier save left it out: the server answers only with a token
    const leftOut = !isBlob && !new URL(url).searchParams.get('token');
    const source = leftOut ? withoutToken + encodeURIComponent(getHelperToken()) : url;
    const load = async (): Promise<string | null> => {
      if (refusal) throw refusal;
      try {
        return await blobToDataUrl(await fetchAsset(source));
      } catch (e) {
        const gone = e instanceof TabletopError && GONE.includes(e.detail);
        if (isBlob || gone) return null;
        refusal = e;
        throw e;
      }
    };
    const loaded = await inTurn(load);
    if (loaded !== null) return loaded;
    missingImages.push(isBlob ? label : fileName(mediaPath(url)));
    return withoutToken;
  };

  const mapString = (value: string, label: string): string | Promise<string> => {
    const kind = classifyAssetUrl(value, base);
    if (kind === 'unproxy') return new URL(value).searchParams.get('url') ?? value;
    if (kind !== 'inline') return value;
    let pending = inlined.get(value);
    if (!pending) {
      pending = inline(value, label);
      inlined.set(value, pending);
    }
    return pending;
  };

  /** `label` is that of the piece around `value`. */
  const walk = async (value: unknown, label = ''): Promise<unknown> => {
    if (typeof value === 'string') return mapString(value, label);
    if (Array.isArray(value)) return Promise.all(value.map((v) => walk(v, label)));
    if (value && typeof value === 'object') {
      const own = 'label' in value && typeof value.label === 'string' ? value.label : '';
      const entries = await Promise.all(
        Object.entries(value).map(async ([k, v]) => [k, await walk(v, own || label)] as const),
      );
      return Object.fromEntries(entries);
    }
    return value;
  };

  // widgets already hold the resolved URLs; the lookup table only keeps embedded images
  const { assetFiles, ...rest } = game;
  const embedded = Object.fromEntries(
    Object.entries(assetFiles ?? {}).filter(([, v]) => v.startsWith('data:')),
  );
  const walked = (await walk(rest)) as TabletopGameDefinition;
  const copy = isThirdPartyImport(game) ? { ...walked, companionPrivate: true } : walked;
  const prepared = Object.keys(embedded).length > 0 ? { ...copy, assetFiles: embedded } : copy;
  return { game: prepared, missingImages };
}
