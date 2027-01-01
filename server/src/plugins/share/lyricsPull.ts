import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../core/types';
import { hashFile } from './hash';
import { lyricsKey, lyricsOf, takeLyrics, type ShareLyrics } from './lyrics';
import type { ShareItem } from './manifest';
import { OfferCheck, type OffersState } from './offerCheck';
import { namesOnlyOwnFiles } from './process/songPaths';
import { fetchItem, PullError, sizeOf, type RemoteShare } from './pullClient';
import { recordingOf } from './pullMerge';
import { theirTxtFile } from './stemMatch';
import { MAX_TXT_BYTES, readRemoteBytes } from './stemPull';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { aiSyncedOn } from '../../plugins/melodiq/services/aiSync';
import { insideFolder } from '../../plugins/melodiq/services/insideFolder';
import { getSongCache } from '../../plugins/melodiq/services/scanner';
import { updateSongTxt } from '../../plugins/melodiq/services/songTxtFile';

/**
 * Taking the other host's lyrics for a song both have with the same recording: offered when they
 * are sung differently there, taken only when asked for. Another recording is never offered, as
 * the timing belongs to the recording (that case is "take their version", `stemPull.ts`).
 */

export interface LyricsCandidate {
  item: ShareItem & { lyrics: ShareLyrics };
  song: Song;
}

/** The songs both libraries have by id whose lyrics differ. */
export function lyricsCandidates(songs: readonly Song[], manifest: ShareItem[]): LyricsCandidate[] {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const result: LyricsCandidate[] = [];
  for (const item of manifest) {
    const song = item.kind === 'song' && item.lyrics ? byId.get(item.id) : undefined;
    if (song?.karaoke && song.txtPath && lyricsKey(song.txtContent) !== item.lyrics!.key) {
      result.push({ item: { ...item, lyrics: item.lyrics! }, song });
    }
  }
  return result;
}

interface LyricsSide {
  changedAt: number;
  /** The host that AI-synced them; null when nothing says so. */
  aiSync: string | null;
}

export interface LyricsOffer {
  id: string;
  title: string;
  artist: string;
  theirs: LyricsSide;
  ours: LyricsSide;
}

interface Comparison {
  ownTxt: string;
  theirTxt: string;
  txtName: string;
  /** Null when the recordings are the same, else the name of theirs. */
  otherRecording: string | null;
}

/** A `.txt` is read and written as UTF-8 only: any other text would lose its umlauts. */
async function compare(
  share: RemoteShare,
  { item, song }: LyricsCandidate,
  signal: AbortSignal,
): Promise<Comparison | null> {
  const ownBytes = await fs.promises.readFile(song.txtPath);
  if (!isUtf8(ownBytes)) return null;
  const ownTxt = ownBytes.toString('utf-8');
  const ownFile = insideFolder(song.folder, recordingOf(ownTxt));
  if (!recordingOf(ownTxt) || !ownFile || (await sizeOf(ownFile)) === null) return null;

  const detail = await fetchItem(share, 'song', item.id, signal);
  const txtFile = theirTxtFile(detail.files, path.basename(song.txtPath));
  if (!txtFile || txtFile.size > MAX_TXT_BYTES) return null;
  const bytes = await readRemoteBytes(share, detail, txtFile, signal);
  if (!isUtf8(bytes)) return null;
  const theirTxt = bytes.toString('utf-8');
  const theirs = lyricsOf(theirTxt, 0);
  if (!theirs || theirs.key === lyricsKey(ownTxt)) return null;

  const theirRecording = recordingOf(theirTxt);
  const recording = detail.files.find((f) => f.name === theirRecording);
  if (!recording) return null;
  const same = (await hashFile(ownFile, signal)) === recording.sha256;
  return { ownTxt, theirTxt, txtName: txtFile.name, otherRecording: same ? null : recording.name };
}

export type LyricsOfferCheck = OfferCheck<LyricsCandidate, LyricsOffer>;

export const checkLyricsOffers = (
  share: RemoteShare,
  manifest: () => Promise<ShareItem[]>,
): LyricsOfferCheck =>
  new OfferCheck(
    async () => lyricsCandidates(getSongCache(), await manifest()),
    async (candidate, signal) => {
      const found = await compare(share, candidate, signal);
      // never offered for another recording, nor a text that reaches for other files here
      if (!found || found.otherRecording !== null || !namesOnlyOwnFiles(found.theirTxt)) {
        return null;
      }
      const { item, song } = candidate;
      return {
        id: song.id,
        title: song.title,
        artist: song.artist,
        theirs: {
          changedAt: item.lyrics.changedAt,
          aiSync: aiSyncedOn(found.theirTxt) ?? null,
        },
        ours: {
          changedAt: (await fs.promises.stat(song.txtPath)).mtimeMs,
          aiSync: aiSyncedOn(found.ownTxt) ?? null,
        },
      };
    },
  );

/** The offers for songs whose lyrics here are still other ones than theirs were. */
export function lyricsOffersState(
  check: LyricsOfferCheck,
  manifest: ShareItem[],
): OffersState<LyricsOffer> {
  const open = new Set(lyricsCandidates(getSongCache(), manifest).map((c) => c.song.id));
  return check.state((offer) => open.has(offer.id));
}

/** Where the replaced `.txt` is kept: hidden, so that neither a scan nor a share sees it. */
export const backupPath = (txtPath: string, at = new Date()): string =>
  path.join(
    path.dirname(txtPath),
    `.${path.basename(txtPath).slice(0, 150)}.${at.toISOString().replace(/[:.]/g, '-')}.bak`,
  );

/**
 * Replaces the lyrics of a song by theirs, in one step and with a copy of the old file next to
 * it. `differs` names what kept it from being done; nothing is changed then.
 */
export async function copyLyrics(
  share: RemoteShare,
  candidate: LyricsCandidate,
  signal: AbortSignal,
): Promise<{ status: 'done' | 'present' | 'differs'; differs: string[] }> {
  const { song } = candidate;
  const found = await compare(share, candidate, signal);
  if (!found) {
    throw new PullError('The lyrics of this song cannot be taken from the other host.');
  }
  const { ownTxt, theirTxt, txtName, otherRecording } = found;
  if (otherRecording !== null) return { status: 'differs', differs: [otherRecording] };
  if (!namesOnlyOwnFiles(theirTxt)) return { status: 'differs', differs: [txtName] };
  const content = takeLyrics(theirTxt, ownTxt);
  if (content === ownTxt) return { status: 'present', differs: [] };

  await updateSongTxt(song.txtPath, async (current) => {
    // the song may have been edited, synced or downloaded again meanwhile
    if (current !== ownTxt) throw new PullError('The song was changed here meanwhile.');
    signal.throwIfAborted();
    await fs.promises.copyFile(song.txtPath, backupPath(song.txtPath), fs.constants.COPYFILE_EXCL);
    return content;
  });
  return { status: 'done', differs: [] };
}
