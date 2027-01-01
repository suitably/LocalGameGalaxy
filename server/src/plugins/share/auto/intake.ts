import type { Song } from '../../../core/types';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { onLibraryChanged } from '../../../plugins/melodiq/services/scanner';
import { backlog } from './library';
import { addItems, newItem, unqueued, type AutoItem, type AutoSource } from './logic';
import type { AutoState, AutoStore } from './store';

/**
 * What gets into the queue: the one place that decides that a song is new in the library and has no
 * stems. It looks at the library the scanner keeps, so the way a song arrived does not matter.
 */
export class AutoIntake {
  private looking: Promise<void> | null = null;
  private again = false;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly store: AutoStore,
    private readonly now: () => number,
    /** After a look; `added` when songs were queued by it. */
    private readonly looked: (added: boolean) => void,
  ) {}

  /** Once the library is read: what arrived meanwhile, and from now on every change. */
  start(): void {
    this.unsubscribe ??= onLibraryChanged(() => this.look());
    this.look('backlog');
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** The queue with these songs; one that is there or was taken out is not added. */
  withSongs(state: AutoState, songs: Song[], source: AutoSource): AutoItem[] {
    return addItems(
      state.items,
      unqueued(songs, [], state.excluded).map((song) =>
        newItem({ songId: song.id, title: song.title, artist: song.artist }, source, this.now()),
      ),
    );
  }

  /** Taken out: not queued again until somebody asks. */
  exclude(songId: string): void {
    this.store.update((state) => ({ excluded: [...new Set([...state.excluded, songId])] }));
  }

  /** Somebody asked for this song's stems: it may be queued again. */
  include(songId: string): void {
    if (!this.store.read().excluded.includes(songId)) return;
    this.store.update((state) => ({ excluded: state.excluded.filter((id) => id !== songId) }));
    this.look();
  }

  /** One look at a time; a change during a look gives another one. */
  private look(source: AutoSource = 'download'): void {
    if (!this.unsubscribe || !this.store.read().enabled) return;
    if (this.looking) {
      this.again = true;
      return;
    }
    this.looking = this.add(source)
      .catch((e: unknown) => {
        console.warn('[Share] Automatic separation:', e instanceof Error ? e.message : e);
      })
      .finally(() => {
        this.looking = null;
        if (this.again) {
          this.again = false;
          this.look();
        }
      });
  }

  private async add(source: AutoSource): Promise<void> {
    const { items, excluded } = this.store.read();
    const songs = await backlog(items, excluded);
    if (songs.length > 0) {
      this.store.update((state) =>
        state.enabled ? { items: this.withSongs(state, songs, source) } : {},
      );
    }
    this.looked(songs.length > 0);
  }
}
