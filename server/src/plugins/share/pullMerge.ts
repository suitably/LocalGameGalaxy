import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { hashFile } from './hash';
import type { ShareFileWithHash } from './manifest';
import { PullError, sizeOf } from './pullClient';
import { targetPath } from './pullPlan';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { insideFolder } from '../../plugins/melodiq/services/insideFolder';
import { getSongCache } from '../../plugins/melodiq/services/scanner';
import { isLibraryRoot } from '../../plugins/melodiq/services/songArchive';
import { isStemFile, namedAudio } from '../../plugins/melodiq/services/songAudio';
import { inSongFolder, SONG_META_FILE } from '../../plugins/melodiq/services/songFolder';
import { updateSongTxt, writeSongTxt } from '../../plugins/melodiq/services/songTxtFile';
import { headerValue, setHeaders } from '../../plugins/melodiq/services/ultrastarTxt';

/**
 * How an item is merged into a folder that may already hold some of it: compared file by file by
 * content. Missing files are added, a file with other content stays as it is (`differs`), and a
 * song's own `.txt` gets the headers of the stems that came with it.
 */

export interface MergePlan {
  missing: ShareFileWithHash[];
  same: ShareFileWithHash[];
  differs: ShareFileWithHash[];
  /** The other side's stems fit the recording here; false also when nothing needed the answer. */
  stemsFit: boolean;
}

export const isSongTxt = (name: string): boolean => /^[^/]+\.txt$/i.test(name);

const isGameDefinition = (name: string): boolean => /^[^/]+\.json$/i.test(name);

const readText = (file: string): Promise<string> => fs.promises.readFile(file, 'utf-8');

/** The full recording a `.txt` names; after a separation `#MP3` is the instrumental. */
export const recordingOf = (txt: string): string =>
  headerValue(txt, 'ORIGINAL') || headerValue(txt, 'ORIGINALAUDIO') || namedAudio(txt);

/**
 * False when a song of the folder has a recording the other side does not have: its stems belong
 * to another cut and would play out of sync. A link instead of a file cannot be compared. In a
 * library folder itself, only the songs that both sides have count: the others are not this one.
 */
async function sameRecordings(
  folder: string,
  remote: ShareFileWithHash[],
  signal?: AbortSignal,
): Promise<boolean> {
  const hashes = new Set(remote.map((f) => f.sha256));
  const names = await fs.promises.readdir(folder).catch(() => [] as string[]);
  const loose = isLibraryRoot(folder);
  const own = (name: string) => !loose || remote.some((f) => f.name === name);
  for (const name of names.filter((n) => isSongTxt(n) && !n.startsWith('.') && own(n))) {
    const recording = recordingOf(await readText(path.join(folder, name)));
    if (!recording) continue;
    const file = insideFolder(folder, recording);
    const size = file === null ? -1 : await sizeOf(file);
    if (size === null) continue;
    // outside the folder, a link or a device: it cannot be compared
    if (file === null || size < 0 || !hashes.has(await hashFile(file, signal))) return false;
  }
  return true;
}

export async function planMerge(
  folder: string,
  files: ShareFileWithHash[],
  isSong: boolean,
  signal?: AbortSignal,
): Promise<MergePlan> {
  const plan: MergePlan = { missing: [], same: [], differs: [], stemsFit: false };
  for (const file of files) {
    const target = targetPath(folder, file.name);
    const size = await sizeOf(target);
    if (size === null) plan.missing.push(file);
    else if (size === file.size && (await hashFile(target, signal)) === file.sha256)
      plan.same.push(file);
    else plan.differs.push(file);
  }
  if (!isSong) {
    // another version of the game, or another game: its images are of no use to the one here
    if (plan.differs.some((f) => isGameDefinition(f.name))) plan.missing = [];
    return plan;
  }
  const isStem = (file: ShareFileWithHash) => isStemFile(path.posix.basename(file.name));
  if (plan.missing.some(isStem) || plan.differs.some((f) => isSongTxt(f.name))) {
    plan.stemsFit = await sameRecordings(folder, files, signal);
    if (!plan.stemsFit) {
      plan.differs.push(...plan.missing.filter(isStem));
      plan.missing = plan.missing.filter((f) => !isStem(f));
    }
  }
  return plan;
}

/**
 * False when the other side's `song.json` (downloaded to `metaFile`) would give a song that is
 * already in `folder` another id: its favourites, playlists and scores would no longer find it.
 */
async function keepsSongIds(folder: string, metaFile: string): Promise<boolean> {
  const here = getSongCache().filter((s) => path.resolve(s.folder) === path.resolve(folder));
  if (here.length === 0) return true;
  try {
    const id = (JSON.parse(await readText(metaFile)) as { id?: unknown } | null)?.id;
    return !id || here.some((s) => s.id === id || s.legacyId === id);
  } catch {
    return false;
  }
}

const AUDIO_HEADERS = ['MP3', 'AUDIO', 'VOCALS', 'INSTRUMENTAL', 'ORIGINAL', 'ORIGINALAUDIO'];

/**
 * Whether a missing file of a song, downloaded to `part`, may be added to `folder`: not a
 * `song.json` that changes an id, and not a `.txt` that names a file which is another one here.
 */
export async function fitsSongFolder(
  folder: string,
  name: string,
  part: string,
  differs: ShareFileWithHash[],
): Promise<boolean> {
  if (name === SONG_META_FILE) return keepsSongIds(folder, part);
  if (!isSongTxt(name) || differs.length === 0) return true;
  const txt = await readText(part);
  return !AUDIO_HEADERS.some((key) => differs.some((f) => f.name === headerValue(txt, key)));
}

/** Text of a `.txt` here; null when it is not UTF-8: writing it back would destroy its umlauts. */
export async function readPatchable(file: string): Promise<string | null> {
  const bytes = await fs.promises.readFile(file);
  return isUtf8(bytes) ? bytes.toString('utf-8') : null;
}

/**
 * The headers that make the local `.txt` use the stems `theirs` names, the way a separation on
 * this server would write them. `usable` are the files that are here with the other side's
 * content; a stem the local `.txt` already names and has stays. Null when nothing changes.
 */
export function stemHeaders(
  ours: string,
  theirs: string,
  usable: ReadonlySet<string>,
  exists: (name: string) => boolean,
): Record<string, string | null> | null {
  const headers: Record<string, string | null> = {};
  for (const key of ['VOCALS', 'INSTRUMENTAL']) {
    const stem = headerValue(theirs, key);
    const own = headerValue(ours, key);
    if (usable.has(stem) && !(own && exists(own))) headers[key] = stem;
  }
  const instrumental = headers.INSTRUMENTAL;
  const recording = recordingOf(ours);
  if (instrumental && namedAudio(theirs) === instrumental && recording && exists(recording)) {
    Object.assign(headers, { MP3: instrumental, ORIGINAL: recording, ORIGINALAUDIO: null });
  }
  return Object.keys(headers).length > 0 ? headers : null;
}

/** New headers for a `.txt`, or its whole new text. */
export type TxtPatch = { path: string } & (
  { headers: Record<string, string | null> } | { content: string }
);

export interface StagedFile {
  part: string;
  target: string;
}

/**
 * Moves the downloaded files into place and rewrites the stem headers. When a step fails, the
 * files added so far are removed again and the `.txt` files get their old text back.
 */
export async function applyMerge(
  folder: string,
  staged: StagedFile[],
  patches: TxtPatch[],
): Promise<void> {
  const added: string[] = [];
  const patched: { path: string; before: string }[] = [];
  try {
    await inSongFolder(folder, async () => {
      for (const { part, target } of staged) {
        // it may have appeared while the others were downloading
        if ((await sizeOf(target)) !== null) {
          throw new PullError(`"${path.basename(target)}" was added here meanwhile.`);
        }
        await fs.promises.rename(part, target);
        added.push(target);
      }
    });
    for (const patch of patches) {
      let before = '';
      await updateSongTxt(patch.path, (current) => {
        if (current === null) throw new PullError('The song file is gone.');
        before = current;
        return 'content' in patch ? patch.content : setHeaders(current, patch.headers);
      });
      patched.push({ path: patch.path, before });
    }
  } catch (e: unknown) {
    for (const patch of patched) await writeSongTxt(patch.path, patch.before);
    for (const file of added) await fs.promises.rm(file, { force: true });
    throw e;
  }
}
