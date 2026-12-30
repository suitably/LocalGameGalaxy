/**
 * Tabletop Game Exporter [ID: GAME-TABLETOP-EXPORTER]
 *
 * The share file of a game: `.json` (the definition) or `.pcio` (ZIP with `template.json` and
 * the embedded images). Both import again through `parsePcioFile` (`nativeGameFile.ts`).
 * Third-party imports are refused (`shareRules.ts`).
 * A file never holds a server key (#2294): `exportGameFile` puts the images in instead of their
 * addresses, and `serializeGameJson` drops the key of any address that is left, e.g. in a text.
 */
import { zipSync, strToU8 } from 'fflate';
import type { TabletopGameDefinition } from './types';
import { sanitizeGameSlug } from './gameValidator';
import { prepareGameForFile } from './serverGameSnapshot';
import { assertShareable } from './shareRules';
import type { MissingImages } from './tabletopServerApi';

export type GameFileFormat = 'json' | 'pcio';

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * An image address of a companion server in JSON text, whatever its host, and the key in it. Both
 * may be percent-encoded, once or more often: as the parameter of another address.
 */
const SERVER_IMAGE =
  /(?:\/|%(?:25)*2F)tabletop(?:\/|%(?:25)*2F)(?:media|proxy-image)(?:\?|%(?:25)*3F)[^"\\\s]*/gi;
const KEY = /((?:[?&;]|%(?:25)*(?:3F|26))token(?:=|%(?:25)*3D))(?:(?!%(?:25)*26)[^&])*/gi;

const withoutKeys = (json: string): string =>
  json.replace(SERVER_IMAGE, (address) => address.replace(KEY, '$1'));

/** The `.json` share file. Throws `ShareBlockedError` for third-party imports. */
export function serializeGameJson(game: TabletopGameDefinition): string {
  assertShareable(game);
  return withoutKeys(JSON.stringify(game, null, 2));
}

function dataUrlBytes(dataUrl: string): Uint8Array | null {
  if (!dataUrl.startsWith('data:')) return null;
  const parts = dataUrl.split(',');
  if (parts.length !== 2) return null;
  const binary = atob(parts[1]);
  const u8 = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) u8[i] = binary.charCodeAt(i);
  return u8;
}

/** The `.pcio` share file. Throws `ShareBlockedError` for third-party imports. */
export function buildPcioArchive(game: TabletopGameDefinition) {
  const zipRecord: Record<string, Uint8Array> = {
    'template.json': strToU8(serializeGameJson(game)),
  };
  for (const [name, dataUrl] of Object.entries(game.assetFiles ?? {})) {
    const bytes = dataUrlBytes(dataUrl);
    if (bytes) zipRecord[name] = bytes;
  }
  return zipSync(zipRecord);
}

const fileBlob = (game: TabletopGameDefinition, format: GameFileFormat): Blob =>
  format === 'json'
    ? new Blob([serializeGameJson(game)], { type: 'application/json' })
    : new Blob([buildPcioArchive(game)], { type: 'application/octet-stream' });

/**
 * Downloads the share file with its images in it, and says which ones could not be loaded.
 * Rejects with `ShareBlockedError` for third-party imports.
 */
export async function exportGameFile(
  game: TabletopGameDefinition,
  format: GameFileFormat,
): Promise<MissingImages> {
  assertShareable(game);
  const { game: prepared, missingImages } = await prepareGameForFile(game);
  triggerBrowserDownload(fileBlob(prepared, format), `${sanitizeGameSlug(game.name)}.${format}`);
  return { missingImages };
}
