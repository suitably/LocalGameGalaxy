import fs from 'node:fs';
import path from 'node:path';
import { inSongFolder } from './songFolder';

/**
 * Writes of a song's karaoke `.txt`. Downloads, separations, AI syncs, uploads and edits can run
 * at the same time for one song: each reads the file again right before it writes and changes only
 * its own part (#1299) [ID: SERVER-MELODIQ-SONG-TXT-FILE]
 */

/** Overwrites a song's karaoke `.txt`. */
export function writeSongTxt(safePath: string, txtContent: string): Promise<void> {
  return inSongFolder(path.dirname(safePath), () =>
    fs.promises.writeFile(safePath, txtContent, 'utf-8'),
  );
}

/** Replaces the `.txt` by `change(its text now)`; `current` is null when there is no file. */
export function updateSongTxt(
  txtPath: string,
  change: (current: string | null) => string | Promise<string>,
): Promise<void> {
  return inSongFolder(path.dirname(txtPath), async () => {
    const current = await fs.promises.readFile(txtPath, 'utf-8').catch((e: unknown) => {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e; // an unreadable file must not be taken for a missing one and overwritten
    });
    await fs.promises.writeFile(txtPath, await change(current), 'utf-8');
  });
}
