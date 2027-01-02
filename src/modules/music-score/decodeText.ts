/**
 * The text of a file whose encoding nobody states (#2605): UTF-16 with its byte order mark, else
 * UTF-8, else Windows-1252 (of which Latin-1 text is a part), as older karaoke and MIDI files use.
 * A UTF-8 text with a few damaged bytes stays UTF-8: only those characters are lost, not every umlaut.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    const utf8 = new TextDecoder().decode(bytes);
    const damaged = utf8.match(/\uFFFD/g)?.length ?? 0;
    const intact = utf8.match(/[^\p{ASCII}\uFFFD]/gu)?.length ?? 0;
    return intact > damaged ? utf8 : new TextDecoder('windows-1252').decode(bytes);
  }
}
