import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { shortDownloadError } from '../../../lib/companion/songDownloadApi';
import type { FailedDownload } from '../logic/downloadPlaceholders';
import type { UsdbSongItem } from '../types';
import { useQueue } from './queueContext';

/**
 * Takes songs whose download failed out of the queue and says so, with the reason and "Try again"
 * (a new download at the end of the queue) (#1297).
 */
export function useFailedDownloads(retryDownload: (song: UsdbSongItem) => unknown) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { queue, removeFromQueue } = useQueue();

  return useCallback(
    (failures: readonly FailedDownload[]) => {
      const jobIds = new Set(failures.map((f) => f.song.jobId));
      queue
        .filter((item) => item.song.isDownloading && jobIds.has(item.song.jobId))
        .forEach((item) => removeFromQueue(item.id));

      for (const { song, kind, error } of failures) {
        const { title, artist, usdbId } = song;
        const reason =
          kind === 'error' ? shortDownloadError(error) : t(`melodiq.download_failure.${kind}`);
        const text = t('melodiq.download_failure.title', { title });
        notify(reason ? `${text} ${reason}` : text, 'error', {
          label: t('melodiq.download_failure.retry'),
          // The server's ids are text: it drops a number from the song's source
          onClick: () =>
            void retryDownload({ usdbId: usdbId ? String(usdbId) : undefined, title, artist }),
        });
      }
    },
    [queue, removeFromQueue, notify, retryDownload, t],
  );
}
