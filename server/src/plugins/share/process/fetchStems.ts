import fs from 'node:fs';
import path from 'node:path';
import { hashFile } from '../hash';
import { fetchItem, PullError, stageFile, type RemoteShare } from '../pullClient';
import { applyMerge, planMerge, readPatchable, stemHeaders, type TxtPatch } from '../pullMerge';
import { targetPath } from '../pullPlan';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { refreshSongFolder } from '../../../plugins/melodiq/services/scanner';
import { clearSeparationFailure } from '../../../plugins/melodiq/services/separationFailure';
import { localRecording } from './recording';
import { separableSong } from './localSong';

/** Both stems of one song; real ones are some ten MiB. */
const MAX_STEMS_BYTES = 1024 * 1024 * 1024;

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
  if ((await hashFile(recording.path, signal)) !== to.recordingHash) {
    throw new PullError('The recording of this song was changed meanwhile.');
  }
  const detail = await fetchItem(share, 'song', from.songId, signal);
  const names = [from.stems.vocals, from.stems.instrumental];
  const large = detail.files.filter((f) => names.includes(f.name));
  // stems are fetched by themselves: a host must not fill the disk with them
  if (large.reduce((sum, f) => sum + f.size, 0) > MAX_STEMS_BYTES) {
    throw new PullError('The stems are too large to copy.');
  }
  const plan = await planMerge(song.folder, detail.files, true, signal);
  if (plan.differs.some((f) => names.includes(f.name))) {
    // left out because another song of the folder is another cut, or a file with other content
    const there = names.some((name) => fs.existsSync(path.join(song.folder, name)));
    throw new PullError(
      there
        ? 'This song already has another file with the name of a stem.'
        : 'Another song in this folder has another recording, so the stems do not fit.',
    );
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
  const ours = await readPatchable(song.txtPath);
  if (ours === null) {
    throw new PullError('The song file is not UTF-8, so it cannot be given the stems.');
  }
  const { vocals, instrumental } = from.stems;
  const headers = stemHeaders(
    ours,
    `#VOCALS:${vocals}\n#INSTRUMENTAL:${instrumental}\n#MP3:${instrumental}\n`,
    usable,
    (name) => usable.has(name) || fs.existsSync(path.resolve(song.folder, name)),
  );
  const patches: TxtPatch[] = headers ? [{ path: song.txtPath, headers }] : [];
  signal.throwIfAborted();
  // the recording must still be the one the stems are made of
  if ((await localRecording(song))?.path !== recording.path) {
    throw new PullError('The recording of this song was changed meanwhile.');
  }
  await applyMerge(song.folder, staged, patches);
  await clearSeparationFailure(song.folder);
  await refreshSongFolder(song.folder);
}
