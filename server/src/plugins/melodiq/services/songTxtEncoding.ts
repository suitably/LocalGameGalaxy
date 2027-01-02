import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';

/**
 * The bytes of a karaoke `.txt` as text and back. Many UltraStar files, above all older ones, are
 * saved as Windows-1252 and not as UTF-8 (#2604). The server writes UTF-8 only
 * [ID: SERVER-MELODIQ-SONG-TXT-ENCODING]
 */

const BOM = '\uFEFF';

// Tables of our own: `TextDecoder` knows these encodings only where Node comes with all of ICU's
// data, which a distribution's package may leave out.
/** What Windows-1252 has at 0x80 to 0x9F; its other characters are those of Latin-1. */
const WINDOWS_1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
/** What Windows-1250 (Central European) has from 0x80 on. */
const WINDOWS_1250 =
  '€\u0081‚\u0083„…†‡\u0088‰Š‹ŚŤŽŹ\u0090‘’“”•–—\u0098™š›śťžź' +
  '\u00a0ˇ˘Ł¤Ą¦§¨©Ş«¬\u00ad®Ż°±˛ł´µ¶·¸ąş»Ľ˝ľż' +
  'ŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢß' +
  'ŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙';

const decodeWith = (table: string, latin1: string): string =>
  latin1.replace(/[\x80-\xff]/g, (char) => table[char.charCodeAt(0) - 0x80] ?? char);

/**
 * The text of a `.txt`, without byte order mark. Bytes that are no UTF-8 are Windows-1252, or
 * Windows-1250 when `#ENCODING` says so; a header that claims anything else is not believed.
 */
export function decodeSongTxt(bytes: Buffer): string {
  const text = bytes.toString('utf-8');
  // a byte order mark says UTF-8 also when some bytes are damaged
  if (text.startsWith(BOM)) return text.slice(1);
  if (isUtf8(bytes)) return text;
  const latin1 = bytes.toString('latin1');
  const isCentral = /^#ENCODING:\s*(CP|WINDOWS)-?1250\b/im.test(latin1);
  return decodeWith(isCentral ? WINDOWS_1250 : WINDOWS_1252, latin1);
}

/** Reads a karaoke `.txt`, whatever it is encoded as. */
export const readSongTxt = async (file: string): Promise<string> =>
  decodeSongTxt(await fs.promises.readFile(file));

/**
 * `text` as it is written: `#ENCODING` must not name the encoding the file had before. A byte order
 * mark in `previous`, the bytes that are replaced, stays for the programs that look for it.
 */
export function encodeSongTxt(text: string, previous?: Buffer | null): string {
  const named = text.replace(
    /^(\uFEFF?#ENCODING:)([^\r\n]*)/gim,
    (line, key: string, value: string) => (/^\s*utf-?8/i.test(value) ? line : `${key}UTF8`),
  );
  const hadMark = previous?.toString('utf-8', 0, 3) === BOM;
  return hadMark && !named.startsWith(BOM) ? BOM + named : named;
}
