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
 * The host of such an address says nothing (#2291): the server writes its tunnel or LAN address into
 * a game while the app may use `localhost`, and a tunnel address changes. So every address of these
 * two routes counts as one of the server set in the app and is loaded from there with the app's own
 * key; the key in the address is never used and never stored.
 * An exported file (#2294) is the same copy for people who may not reach the server at all: an image
 * that cannot be loaded, for whatever reason, is left out and named, and no server address stays.
 */
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
} from '../../../lib/companion/companionSettings';
import { fetchWhole } from '../../../lib/companion/companionRequest';
import { fileTurns } from '../../../lib/companion/fileTurns';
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

const param = (url: string, name: string) =>
  new URLSearchParams(url.slice(url.indexOf('?') + 1)).get(name) ?? '';
const fileName = (path: string) => path.split(/[\\/]/).pop() ?? '';

/** `/tabletop/media` says 403 for a file that is gone; a wrong key is a 401. */
const GONE = ['403', '404', '410'];

/** The copy this device still shows; the save may be about to remove the game that refers to it. */
const cachedCopy = async (urls: string[]): Promise<Blob | undefined> => {
  try {
    const cached = await getCachedBlobs(urls);
    return urls.map((url) => cached.get(url)).find(Boolean);
  } catch {
    return undefined;
  }
};

const defaultFetcher: AssetFetcher = async (url) => {
  const res = await fetchWhole(url);
  if (!res.ok) {
    throw new TabletopError('image_http', String(res.status), fileName(param(url, 'path')));
  }
  return res.blob();
};

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

const MEDIA_ADDRESS = /^https?:\/\/[^?#]+\/tabletop\/media\?(.*&)?path=/;
const PROXY_ADDRESS = /^https?:\/\/[^?#]+\/tabletop\/proxy-image\?(.*&)?url=/;

/** What a string value becomes on the copy; null keeps it as it is. */
export function classifyAssetUrl(value: string): 'inline' | 'unproxy' | null {
  if (value.startsWith('blob:') || MEDIA_ADDRESS.test(value)) return 'inline';
  return PROXY_ADDRESS.test(value) ? 'unproxy' : null;
}

/** The copy that is stored on the server. Rejects when the server refuses or does not answer. */
export const prepareGameForServer = (
  game: TabletopGameDefinition,
  serverBaseUrl: string,
  fetchAsset: AssetFetcher = defaultFetcher,
): Promise<PreparedGame> => prepareGame(game, serverBaseUrl, fetchAsset, 'server');

/** The copy for a file that is given to others; it is made without the server too. */
export const prepareGameForFile = (game: TabletopGameDefinition): Promise<PreparedGame> =>
  prepareGame(game, getHelperUrl(), defaultFetcher, 'file');

async function prepareGame(
  game: TabletopGameDefinition,
  serverBaseUrl: string,
  fetchAsset: AssetFetcher,
  target: 'server' | 'file',
): Promise<PreparedGame> {
  const forFile = target === 'file';
  const base = serverBaseUrl.replace(/\/$/, '');
  const inlined = new Map<string, Promise<string>>();
  const missingImages: string[] = [];
  const inTurn = fileTurns();
  /** Why the server is not asked for the images still waiting; a save stops with it. */
  let refusal: unknown = forFile && !isHelperActive() ? new Error('server switched off') : null;

  /** The address of the file on the server set in the app, with an empty token. */
  const withoutToken = (url: string) =>
    `${base}/tabletop/media?path=${encodeURIComponent(param(url, 'path'))}&token=`;

  /** The image as a data URL, or what stands in for one that no longer exists. */
  const inline = async (url: string, label: string): Promise<string> => {
    const isBlob = url.startsWith('blob:');
    const source = isBlob ? url : withoutToken(url) + encodeURIComponent(getHelperToken());
    const load = async (): Promise<string | null> => {
      if (refusal && !forFile) throw refusal;
      if (refusal && !isBlob) return null;
      try {
        return await blobToDataUrl(await fetchAsset(source));
      } catch (e) {
        const status = e instanceof TabletopError ? e.detail : '';
        if (isBlob || GONE.includes(status)) return null;
        // an error about one image (5xx) does not cost a file the others
        if (!forFile || status === '' || status === '401') refusal = e;
        if (forFile) return null;
        throw e;
      }
    };
    const loaded = await inTurn(load);
    if (loaded !== null) return loaded;
    const cached = isBlob ? undefined : await cachedCopy([url, source]);
    if (cached) return blobToDataUrl(cached);
    missingImages.push(isBlob ? label : fileName(param(url, 'path')));
    return isBlob || forFile ? '' : withoutToken(url);
  };

  const mapString = (value: string, label: string): string | Promise<string> => {
    const kind = classifyAssetUrl(value);
    if (kind === 'unproxy') return mapString(param(value, 'url'), label);
    if (kind !== 'inline') return value;
    // the same file under two addresses of the server is one image
    const key = value.startsWith('blob:') ? value : withoutToken(value);
    let pending = inlined.get(key);
    if (!pending) {
      pending = inline(value, label);
      inlined.set(key, pending);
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
