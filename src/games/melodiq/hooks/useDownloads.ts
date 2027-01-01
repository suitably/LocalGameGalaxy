import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import {
  concernsServerConnection,
  onCompanionSettingsChanged,
} from '../../../lib/companion/companionSettingsEvents';
import { hasSongBackend } from '../../../lib/deviceSongs';
import { melodiqFetch } from '../api/melodiqFetch';
import { can } from '../logic/permissions';
import type { SeparationFailure } from '../logic/separationFailure';
import { type UsdbSongItem } from '../types';
import { useSongDownloader } from './useSongDownloader';

export interface DownloadJob {
  jobId: string;
  songId?: string;
  type?: 'separate' | 'full-sync' | 'install' | string;
  safeName?: string;
  usdbId?: string | null;
  artist?: string;
  title?: string;
  videoMode?: string;
  status: 'pending' | 'running' | 'done' | 'error';
  progress: number;
  error: string | null;
  /** Reason and text of a failed separation job (#944). */
  failure?: SeparationFailure;
  log: string[];
}

/** A phone asks its host; a host without a server or an app in its place has no jobs. */
const canHaveJobs = () =>
  new URLSearchParams(window.location.search).get('role') === 'client' || hasSongBackend();

export function useDownloads(pollingIntervalMs: number = 2000) {
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  /** Counts connection changes: each starts the polling anew, also after a refusal (#2266). */
  const [connectionChanges, setConnectionChanges] = useState(0);

  useEffect(
    () =>
      onCompanionSettingsChanged((detail) => {
        if (concernsServerConnection(detail)) setConnectionChanges((n) => n + 1);
      }),
    [],
  );

  useEffect(() => {
    let isMounted = true;
    let timeoutId: number;

    const fetchJobs = async () => {
      try {
        const dataUsdb = await melodiqFetch<DownloadJob[]>('/api/usdb/jobs');
        const dataSeparator = await melodiqFetch<DownloadJob[]>('/api/separator/jobs');

        if (isMounted) {
          setJobs([...dataUsdb, ...dataSeparator]);
        }
      } catch (err) {
        if (err instanceof CompanionRequestError && (err.status === 401 || err.status === 403)) {
          console.error('Helper server token invalid. Stopping download polling.');
          isMounted = false; // Stop polling until the server connection changes
        }
      }

      if (isMounted) {
        timeoutId = window.setTimeout(fetchJobs, pollingIntervalMs);
      }
    };

    // 0 means disabled (e.g., on client phones, download tracking is irrelevant)
    if (pollingIntervalMs === 0 || !canHaveJobs()) return;

    fetchJobs();

    return () => {
      isMounted = false;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [pollingIntervalMs, connectionChanges]);

  return { jobs };
}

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
