import { useTranslation } from 'react-i18next';
import { melodiqFetch } from '../api/melodiqFetch';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import type { UsdbSongItem } from '../types';
import type { SongMeta } from '../db';

interface UseSongDownloaderProps {
  addToQueue: (song: SongMeta, requester?: string) => void;
  setFeedbackMessage: (msg: string | null) => void;
}

export const useSongDownloader = ({ addToQueue, setFeedbackMessage }: UseSongDownloaderProps) => {
  const { t } = useTranslation();
  const triggerSongDownload = async (
    usdbSong: UsdbSongItem,
    videoMode: string = 'stream',
  ): Promise<string[] | null> => {
    let failure = t('melodiq.download_failed');
    try {
      const data = await melodiqFetch<{ jobIds?: string[] }>('/api/usdb/download', {
        method: 'POST',
        body: JSON.stringify({
          usdbId: usdbSong.usdbId,
          artist: usdbSong.artist,
          title: usdbSong.title,
          videoMode,
        }),
      });
      if (data.jobIds && data.jobIds.length > 0) {
        return data.jobIds;
      }
    } catch (err) {
      console.error('Download failed', err);
      // e.g. a key that may not replace a song that is there (#2227)
      failure = companionErrorText(t, err, failure);
    }
    setFeedbackMessage(failure);
    return null;
  };

  const handleDownloadOnly = async (usdbSong: UsdbSongItem) => {
    const jobIds = await triggerSongDownload(usdbSong);
    if (jobIds) {
      setFeedbackMessage(t('melodiq.download_started', { title: usdbSong.title }));
    }
  };

  const handleDownloadAndQueue = async (usdbSong: UsdbSongItem) => {
    const jobIds = await triggerSongDownload(usdbSong);
    if (jobIds) {
      const jobId = jobIds[0];
      const dummySong: SongMeta = {
        id: `dl-${jobId}`,
        title: usdbSong.title,
        artist: usdbSong.artist,
        usdbId: Number(usdbSong.usdbId) || undefined,
        isDownloading: true,
        jobId: jobId,
      };
      addToQueue(dummySong, 'User');
      setFeedbackMessage(t('melodiq.download_queued', { title: usdbSong.title }));
    }
  };

  return { handleDownloadOnly, handleDownloadAndQueue };
};
