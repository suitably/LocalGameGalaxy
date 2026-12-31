import fs from 'node:fs';
import path from 'node:path';
import { hashFile } from '../hash';
import { fetchItem, PullError, stageFile, type RemoteShare } from '../pullClient';
import { applyMerge, planMerge, stemHeaders, type TxtPatch } from '../pullMerge';
import { targetPath } from '../pullPlan';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { refreshSongFolder } from '../../../plugins/melodiq/services/scanner';
import { clearSeparationFailure } from '../../../plugins/melodiq/services/separationFailure';
import { localRecording } from './recording';
import { separableSong } from './localSong';

/**
 * Copies the two stems of the other server's song into this one with the per-file merge of a pull:
 * nothing is replaced, and the `.txt` gets the headers a separation here would write.
 */
export async function fetchStems(
  share: RemoteShare,
  from: { songId: string; stems: { vocals: string; instrumental: string } },
  to: { songId: string; recordingHash: string },
  signal: AbortSignal,
): Promise<void> {
  const { song, recording } = await separableSong(to.songId);
  if ((await hashFile(recording.path)) !== to.recordingHash) {
    throw new PullError('The recording of this song was changed meanwhile.');
  }
  const detail = await fetchItem(share, 'song', from.songId, signal);
  const names = [from.stems.vocals, from.stems.instrumental];
  const plan = await planMerge(song.folder, detail.files, true);
  if (plan.differs.some((f) => names.includes(f.name))) {
    throw new PullError('This song already has another file with the name of a stem.');
  }
  const usable = new Set([...plan.same, ...plan.missing].map((f) => f.name));
  if (!names.every((name) => usable.has(name))) {
    throw new PullError('The other device no longer has the stems of this song.');
  }

  const staged = [];
  for (const file of plan.missing.filter((f) => names.includes(f.name))) {
    const target = targetPath(song.folder, file.name);
    staged.push({ part: await stageFile(share, detail, file, target, { signal }), target });
  }
  const ours = await fs.promises.readFile(song.txtPath, 'utf-8');
  const { vocals, instrumental } = from.stems;
  const headers = stemHeaders(
    ours,
    `#VOCALS:${vocals}\n#INSTRUMENTAL:${instrumental}\n#MP3:${instrumental}\n`,
    usable,
    (name) => usable.has(name) || fs.existsSync(path.resolve(song.folder, name)),
  );
  const patches: TxtPatch[] = headers ? [{ path: song.txtPath, before: ours, headers }] : [];
  signal.throwIfAborted();
  // the recording must still be the one the stems are made of
  if ((await localRecording(song))?.path !== recording.path) {
    throw new PullError('The recording of this song was changed meanwhile.');
  }
  await applyMerge(song.folder, staged, patches);
  await clearSeparationFailure(song.folder);
  await refreshSongFolder(song.folder);
}
