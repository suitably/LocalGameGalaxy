import { copyLyrics, lyricsCandidates } from './lyricsPull';
import type { ShareItem } from './manifest';
import type { RemoteShare } from './pullClient';
import type { PullItemState, PullItemStatus } from './pullManager';
import { indexItem } from './pullTargets';
import { stemCandidates } from './stemMatch';
import { copyStems, type StemChoice } from './stemPull';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../plugins/melodiq/services/scanner';

/** The parts of a copy job that add to a song which is here, rather than copy an item. */

export async function copySongStems(
  share: RemoteShare,
  item: ShareItem,
  choice: StemChoice,
  state: PullItemState,
  signal: AbortSignal,
): Promise<PullItemStatus> {
  const [candidate] = stemCandidates(getSongCache(), [item]);
  if (!candidate) return 'present';
  const result = await copyStems(share, candidate, choice, {
    signal,
    onProgress: (done, total) => {
      state.bytesDone = done;
      state.bytesTotal = total;
    },
  });
  state.differs = result.differs;
  if (result.status === 'done') await indexItem('song', candidate.song.folder);
  return result.status;
}

export async function takeSongLyrics(
  share: RemoteShare,
  item: ShareItem,
  state: PullItemState,
  signal: AbortSignal,
): Promise<PullItemStatus> {
  const [candidate] = lyricsCandidates(getSongCache(), [item]);
  if (!candidate) return 'present';
  // a text file: its size does not matter for the progress
  state.bytesTotal = 0;
  const result = await copyLyrics(share, candidate, signal);
  state.differs = result.differs;
  if (result.status === 'done') await indexItem('song', candidate.song.folder);
  return result.status;
}
