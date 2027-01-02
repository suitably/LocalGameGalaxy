import fs from 'node:fs';
import path from 'node:path';
import { replaceUserFile } from '../../../utils/atomicWrite';
import { inSongFolder } from './songFolder';
import { decodeSongTxt, encodeSongTxt } from './songTxtEncoding';

/**
 * Writes of a song's karaoke `.txt`. Downloads, separations, AI syncs, uploads and edits can run
 * at the same time for one song: each reads the file again right before it writes and changes only
 * its own part (#1299). Readers take no lock, so the file is replaced in one step (#2273)
 * [ID: SERVER-MELODIQ-SONG-TXT-FILE]
 */

/** Overwrites a song's karaoke `.txt`. */
export function writeSongTxt(safePath: string, txtContent: string): Promise<void> {
  return inSongFolder(path.dirname(safePath), () =>
    replaceUserFile(safePath, encodeSongTxt(txtContent)),
  );
}

/**
 * Replaces the `.txt` by `change(its text now)`; `current` is null when there is no file. The file
 * is UTF-8 afterwards, whatever it was (#2604).
 */
export function updateSongTxt(
  txtPath: string,
  change: (current: string | null) => string | Promise<string>,
): Promise<void> {
  return inSongFolder(path.dirname(txtPath), async () => {
    const bytes = await fs.promises.readFile(txtPath).catch((e: unknown) => {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e; // an unreadable file must not be taken for a missing one and overwritten
    });
    const text = await change(bytes && decodeSongTxt(bytes));
    await replaceUserFile(txtPath, encodeSongTxt(text, bytes));
  });
}
