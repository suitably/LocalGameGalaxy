import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { markAiSynced } from './aiSync';
import { isAudioOfOthers } from './folderAudio';
import { audioStamp, namedAudio } from './songAudio';
import { readSongTxt } from './songTxtEncoding';
import { updateSongTxt } from './songTxtFile';
import { withAlignedNotes } from './ultrastarTxt';

const AUDIO_REPLACED =
  'The audio was replaced before the AI sync ended. Please start the sync again.';

/**
 * Runs the aligner on a copy of the song's `.txt` and takes its notes and `#GAP` over at the end
 * (#1299). Headers changed meanwhile (a new video) stay. When the lyrics or the recording changed,
 * the result no longer fits: nothing is written and the job fails with the reason. A written
 * result says in `#AISYNC` which host made it, so that another host can offer to take it.
 */
export async function alignSongTxt(
  txtPath: string,
  audioPath: string,
  align: (copyPath: string) => Promise<void>,
): Promise<void> {
  const songDir = path.dirname(txtPath);
  if (await isAudioOfOthers(songDir, path.basename(audioPath), path.basename(txtPath))) {
    throw new Error(AUDIO_REPLACED);
  }
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'melodiq-align-'));
  try {
    const copyPath = path.join(tmpDir, 'song.txt');
    const before = await readSongTxt(txtPath);
    await fs.promises.writeFile(copyPath, before);
    const audioBefore = await audioStamp(audioPath);

    await align(copyPath);

    const aligned = await fs.promises.readFile(copyPath, 'utf-8');
    if ((await audioStamp(audioPath)) !== audioBefore) {
      throw new Error(AUDIO_REPLACED);
    }
    if (aligned === before) return; // nothing recognised: the script leaves the text as it is
    await updateSongTxt(txtPath, (current) => {
      if (current !== null && namedAudio(current) !== namedAudio(before)) {
        throw new Error(AUDIO_REPLACED);
      }
      const merged = current === null ? null : withAlignedNotes(before, current, aligned);
      if (merged === null) {
        throw new Error('The lyrics were changed during the AI sync. Please start the sync again.');
      }
      return markAiSynced(merged, os.hostname());
    });
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
}
