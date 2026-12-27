/** Ids, folder and file names of songs on this device [ID: LIB-DEVICE-SONGS-IDS] */

const PREFIX = 'device:';

/** Id of the song whose `.txt` is at `txtPath` in the songs folder. */
export const deviceSongId = (txtPath: string): string => `${PREFIX}${txtPath}`;

/** Top folder of a device song; undefined for any other id and for a song without a folder. */
export function deviceSongFolder(id: string): string | undefined {
  if (!id.startsWith(PREFIX)) return undefined;
  const [folder, ...rest] = id.slice(PREFIX.length).split('/');
  return folder && rest.length > 0 ? folder : undefined;
}

/** Longest file name Android's file systems take is 255 bytes; an extension has to fit too. */
const MAX_NAME_BYTES = 180;
// eslint-disable-next-line no-control-regex -- control characters are what it removes
const NOT_IN_NAMES = /[\u0000-\u001f\u007f"*/:<>?\\|]/g;

/** `Artist - Title` as a folder and file name; '' when nothing usable is left. */
export function songBaseName(artist: string, title: string): string {
  const clean = (text: string) => text.replace(NOT_IN_NAMES, '').replace(/\s+/g, ' ').trim();
  const parts = [clean(artist), clean(title)].filter(Boolean);
  let name = parts.join(' - ').replace(/^\.+/, '');
  const bytes = (text: string) => new TextEncoder().encode(text).length;
  while (bytes(name) > MAX_NAME_BYTES) name = [...name].slice(0, -1).join('');
  return name.replace(/[. ]+$/, '').trim();
}
