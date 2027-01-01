import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Song } from '../../core/types';
import { hashFile } from './hash';
import type { ShareFileWithHash, ShareItemDetail } from './manifest';
import {
  fetchItem,
  MAX_STEMS_BYTES,
  PullError,
  sizeOf,
  stageFile,
  type RemoteShare,
} from './pullClient';
import { applyMerge, readPatchable, recordingOf, type StagedFile } from './pullMerge';
import { targetPath } from './pullPlan';
import { namesOnlyOwnFiles } from './process/songPaths';
import {
  addStemHeaders,
  freeName,
  playsInstrumental,
  takenTxt,
  theirTxtFile,
  theirVersion,
  type LocalNames,
  type StemCandidate,
  type TheirVersion,
} from './stemMatch';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { insideFolder } from '../../plugins/melodiq/services/insideFolder';
import { audioOfOtherTxts, fileKey } from '../../plugins/melodiq/services/folderAudio';
import { headerValue } from '../../plugins/melodiq/services/ultrastarTxt';

/**
 * Fetching the stems of a song that is here already: only the stems, when they were made from the
 * recording here, else, on request, the other host's recording, stems and `.txt` as one set.
 */

export type StemChoice = 'add' | 'replace';

export interface StemComparison {
  detail: ShareItemDetail;
  version: TheirVersion;
  /** Their `.txt`: its name and its text. */
  txtName: string;
  theirTxt: string;
  ownTxt: string;
  /** Our recording, as our `.txt` names it. */
  ownRecording: string;
  same: boolean;
}

/** A larger karaoke `.txt` is none. */
export const MAX_TXT_BYTES = 2 * 1024 * 1024;

/** A small text file of theirs, read without leaving anything in the library. */
export async function readRemoteBytes(
  share: RemoteShare,
  detail: ShareItemDetail,
  file: ShareFileWithHash,
  signal?: AbortSignal,
): Promise<Buffer> {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'share-txt-'));
  try {
    const part = await stageFile(share, detail, file, path.join(dir, 'song.txt'), { signal });
    return await fs.promises.readFile(part);
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

/**
 * Compares their version of a song with ours; null when there is nothing to compare: they have no
 * complete set of stems, or our song has no recording of its own.
 */
export async function compareStems(
  share: RemoteShare,
  { item, song }: StemCandidate,
  signal?: AbortSignal,
): Promise<StemComparison | null> {
  const ownTxt = await fs.promises.readFile(song.txtPath, 'utf-8');
  const ownRecording = recordingOf(ownTxt);
  const ownFile = insideFolder(song.folder, ownRecording);
  if (!ownRecording || !ownFile || (await sizeOf(ownFile)) === null) return null;

  const detail = await fetchItem(share, 'song', item.id, signal);
  const txtFile = theirTxtFile(detail.files, path.basename(song.txtPath));
  // compared without being asked: nothing large is read for it
  if (!txtFile || txtFile.size > MAX_TXT_BYTES) return null;
  const bytes = await readRemoteBytes(share, detail, txtFile, signal);
  const theirTxt = bytes.toString(isUtf8(bytes) ? 'utf-8' : 'latin1');
  const version = theirVersion(detail.files, theirTxt);
  if (!version || version.vocals.size + version.instrumental.size > MAX_STEMS_BYTES) return null;
  const same = (await hashFile(ownFile, signal)) === version.recording.sha256;
  return { detail, version, txtName: txtFile.name, theirTxt, ownTxt, ownRecording, same };
}

/** Bytes a fetch of this comparison downloads at most. */
export const stemBytes = ({ version, same }: StemComparison): number =>
  version.vocals.size + version.instrumental.size + (same ? 0 : version.recording.size);

interface Placed {
  /** Name of the file in the song's folder. */
  name: string;
  /** Null when the file is here already. */
  staged: StagedFile | null;
}

/**
 * Downloads a file next to its place under a name nothing else has: an existing file is never
 * written over, so the song changes only when its `.txt` does.
 */
async function place(
  share: RemoteShare,
  detail: ShareItemDetail,
  file: ShareFileWithHash,
  song: Song,
  signal: AbortSignal,
  onBytes: (bytes: number) => void,
): Promise<Placed> {
  const present = new Set<string>();
  let name = file.name;
  while ((await sizeOf(targetPath(song.folder, name))) !== null) {
    const here = targetPath(song.folder, name);
    if ((await sizeOf(here)) === file.size && (await hashFile(here, signal)) === file.sha256) {
      return { name, staged: null };
    }
    present.add(name);
    name = freeName(file.name, (candidate) => present.has(candidate));
  }
  const target = targetPath(song.folder, name);
  const part = await stageFile(share, detail, file, target, { signal, onProgress: onBytes });
  return { name, staged: { part, target } };
}

/** Removes the recording that was replaced, unless another song or header of ours uses it. */
async function dropOldRecording(song: Song, old: string, txt: string): Promise<void> {
  const key = (name: string) => fileKey(song.folder, name);
  const used = await audioOfOtherTxts(song.folder, path.basename(song.txtPath));
  for (const header of ['MP3', 'VIDEO', 'VOCALS', 'INSTRUMENTAL', 'ORIGINAL']) {
    const value = headerValue(txt, header);
    if (value) used.add(key(value));
  }
  const file = path.resolve(song.folder, old);
  if (path.dirname(file) !== path.resolve(song.folder) || used.has(key(old))) return;
  await fs.promises.rm(file, { force: true }).catch((e: unknown) => {
    console.warn('[Share] Could not delete the replaced recording:', e);
  });
}

export interface StemCopy {
  signal: AbortSignal;
  onProgress: (done: number, total: number) => void;
}

/**
 * Fetches what `choice` asks for. `differs` names their recording when it is another one and was
 * not asked to be taken: nothing is changed then.
 */
export async function copyStems(
  share: RemoteShare,
  candidate: StemCandidate,
  choice: StemChoice,
  { signal, onProgress }: StemCopy,
): Promise<{ status: 'done' | 'differs'; differs: string[] }> {
  const { song } = candidate;
  const found = await compareStems(share, candidate, signal);
  if (!found) throw new PullError('The other host has no separated tracks for this song.');
  const { detail, version, theirTxt, ownTxt, ownRecording, same } = found;
  if (!same && choice !== 'replace') {
    return { status: 'differs', differs: [version.recording.name] };
  }
  // their `.txt` becomes ours: it must not reach for other files here
  if (!same && !namesOnlyOwnFiles(theirTxt)) {
    return { status: 'differs', differs: [found.txtName] };
  }

  const total = stemBytes(found);
  let before = 0;
  const staged: StagedFile[] = [];
  const fetchFile = async (file: ShareFileWithHash): Promise<string> => {
    const placed = await place(share, detail, file, song, signal, (bytes) =>
      onProgress(before + bytes, total),
    );
    before += file.size;
    onProgress(before, total);
    if (placed.staged) staged.push(placed.staged);
    return placed.name;
  };
  const names: LocalNames = {
    recording: same ? ownRecording : await fetchFile(version.recording),
    vocals: await fetchFile(version.vocals),
    instrumental: await fetchFile(version.instrumental),
  };

  signal.throwIfAborted();
  // the song may have been edited or downloaded again while the files arrived
  if ((await fs.promises.readFile(song.txtPath, 'utf-8')) !== ownTxt) {
    throw new PullError('The song was changed here meanwhile.');
  }
  if (same) {
    // a `.txt` that is not UTF-8 is not rewritten; the stems are then found by their names
    const patchable = (await readPatchable(song.txtPath)) !== null;
    const headers = addStemHeaders(names, playsInstrumental(theirTxt));
    await applyMerge(song.folder, staged, patchable ? [{ path: song.txtPath, headers }] : []);
  } else {
    const content = takenTxt(theirTxt, ownTxt, song, names);
    await applyMerge(song.folder, staged, [{ path: song.txtPath, content }]);
    await dropOldRecording(song, ownRecording, content);
  }
  return { status: 'done', differs: [] };
}
