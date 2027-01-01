import { PullError, UnreachableError } from './pullClient';

export interface OffersState<O> {
  checking: boolean;
  /** Songs both have that are to be compared, and how many of them are done. */
  total: number;
  checked: number;
  /** Songs that could not be compared. */
  failed: number;
  offers: O[];
}

/**
 * The comparison for one connection. It runs in the background, one song after another: the other
 * host reads every file of a song to hash it, so only candidates are asked for.
 */
export class OfferCheck<C, O> {
  private readonly abort = new AbortController();
  private readonly offers: O[] = [];
  private checking = true;
  private total = 0;
  private checked = 0;
  private failed = 0;

  constructor(
    candidates: () => Promise<C[]>,
    compare: (candidate: C, signal: AbortSignal) => Promise<O | null>,
  ) {
    void this.run(candidates, compare)
      .catch((e: unknown) => {
        if (!this.abort.signal.aborted && !(e instanceof PullError)) {
          console.warn('[Share] Comparing songs failed:', e);
        }
        this.failed = Math.max(1, this.total - this.checked + this.failed);
      })
      .finally(() => {
        this.checking = false;
      });
  }

  private async run(
    candidates: () => Promise<C[]>,
    compare: (candidate: C, signal: AbortSignal) => Promise<O | null>,
  ): Promise<void> {
    const list = await candidates();
    this.total = list.length;
    for (const candidate of list) {
      this.abort.signal.throwIfAborted();
      try {
        const offer = await compare(candidate, this.abort.signal);
        if (offer) this.offers.push(offer);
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

  /** The offers that `open` still holds for. */
  state(open: (offer: O) => boolean): OffersState<O> {
    return {
      checking: this.checking,
      total: this.total,
      checked: this.checked,
      failed: this.failed,
      offers: this.offers.filter(open),
    };
  }
}
