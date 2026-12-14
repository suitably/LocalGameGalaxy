import { useTranslation } from 'react-i18next';
import { useSongDownloader } from './useSongDownloader';
import { can } from '../logic/permissions';
import { type UsdbSongItem } from '../types';

type DownloaderArgs = Parameters<typeof useSongDownloader>[0];

/** Song download handlers that clients may only use as admin / queue manager. */
export function useGuardedDownloads(
  isClient: boolean,
  clientRole: string | null | undefined,
  args: DownloaderArgs,
) {
  const { t } = useTranslation();
  const { handleDownloadOnly, handleDownloadAndQueue } = useSongDownloader(args);
  const canDownload = !isClient || can(clientRole ?? undefined, 'download');

  const guard =
    (run: (song: UsdbSongItem) => Promise<unknown>) => async (usdbSong: UsdbSongItem) => {
      if (!canDownload) {
        args.setFeedbackMessage(t('melodiq.download_manager_only'));
        return;
      }
      return run(usdbSong);
    };

  return {
    canDownload,
    handleDownloadOnly: guard(handleDownloadOnly),
    handleDownloadAndQueue: guard(handleDownloadAndQueue),
  };
}
