import { PullError, UnreachableError, type RemoteShare } from './pullClient';
import type { ShareItem } from './manifest';
import { compareStems, stemBytes } from './stemPull';
import { stemCandidates } from './stemMatch';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../plugins/melodiq/services/scanner';

export interface StemOffer {
  id: string;
  title: string;
  artist: string;
  /** `same`: the stems can be added. `different`: only their whole version can be taken. */
  recording: 'same' | 'different';
  bytes: number;
}

export interface StemOffersState {
  checking: boolean;
  /** Songs both have, without stems here: how many are compared, and how many of them are done. */
  total: number;
  checked: number;
  /** Songs that could not be compared. */
  failed: number;
  offers: StemOffer[];
}

/**
 * The comparison for one connection. It runs in the background, one song after another: the other
 * host reads every file of a song to hash it, so only songs both have are asked for.
 */
export class StemOfferCheck {
  private readonly abort = new AbortController();
  private readonly offers: StemOffer[] = [];
  private checking = true;
  private total = 0;
  private checked = 0;
  private failed = 0;

  constructor(share: RemoteShare, manifest: () => Promise<ShareItem[]>) {
    void this.run(share, manifest)
      .catch((e: unknown) => {
        if (!this.abort.signal.aborted && !(e instanceof PullError)) {
          console.warn('[Share] Comparing stems failed:', e);
        }
        this.failed = Math.max(1, this.total - this.checked + this.failed);
      })
      .finally(() => {
        this.checking = false;
      });
  }

  private async run(share: RemoteShare, manifest: () => Promise<ShareItem[]>): Promise<void> {
    const candidates = stemCandidates(getSongCache(), await manifest());
    this.total = candidates.length;
    for (const candidate of candidates) {
      this.abort.signal.throwIfAborted();
      try {
        const found = await compareStems(share, candidate, this.abort.signal);
        if (found) {
          const { id, title, artist } = candidate.song;
          const recording = found.same ? 'same' : 'different';
          this.offers.push({ id, title, artist, recording, bytes: stemBytes(found) });
        }
      } catch (e: unknown) {
        if (e instanceof UnreachableError || this.abort.signal.aborted) throw e;
        this.failed += 1;
      }
      this.checked += 1;
    }
  }

  stop(): void {
    this.abort.abort();
  }

  /** The offers for songs that still have no stems here. */
  state(): StemOffersState {
    const open = new Set(
      getSongCache()
        .filter((s) => !s.hasSeparation)
        .map((s) => s.id),
    );
    return {
      checking: this.checking,
      total: this.total,
      checked: this.checked,
      failed: this.failed,
      offers: this.offers.filter((o) => open.has(o.id)),
    };
  }
}
