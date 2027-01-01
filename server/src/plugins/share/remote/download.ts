import type { HostStore } from '../hosts';
import { PullError } from '../pullClient';
import { PullManager, type PullItemState } from '../pullManager';
import type { RemoteLibrary } from './library';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../../plugins/melodiq/services/scanner';

export type DownloadState = Pick<
  PullItemState,
  'id' | 'status' | 'bytesDone' | 'bytesTotal' | 'error'
>;

/**
 * "Download to this device" for a song of another device: the pull of one item, over its own
 * connection, so that a copy the owner set up on the pull page is not disturbed. One at a time.
 */
export class SongDownload {
  private readonly puller: PullManager;
  private starting = false;

  constructor(
    private readonly library: RemoteLibrary,
    hosts: HostStore = library.hosts,
  ) {
    this.puller = new PullManager(hosts);
  }

  async start(songId: string): Promise<DownloadState> {
    const found = this.library.find(songId, getSongCache());
    if (!found) throw new PullError('The song is not available from another device right now.');
    if (this.starting || this.puller.status().running) {
      throw new PullError('A download is running.');
    }
    this.starting = true;
    try {
      await this.puller.connectRemembered(found.hostId);
      await this.puller.start([{ kind: 'song', id: songId }]);
    } finally {
      this.starting = false;
    }
    return this.state() as DownloadState;
  }

  /** The newest download, running or ended; null when there was none. */
  state(): DownloadState | null {
    const item = this.puller.status().items[0];
    if (!item) return null;
    const { id, status, bytesDone, bytesTotal, error } = item;
    return { id, status, bytesDone, bytesTotal, error };
  }
}
