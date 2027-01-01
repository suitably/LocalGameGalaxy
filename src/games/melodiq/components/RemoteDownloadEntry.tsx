import React, { useState } from 'react';
import { ListItemButton, ListItemIcon, ListItemText } from '@mui/material';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import { useTranslation } from 'react-i18next';
import { remoteLibraryApi } from '../../../lib/companion/remoteLibraryApi';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { noteRemoteDownload, useRemoteStatus } from '../hooks/remoteLibraryStore';
import { downloadPercent, isDownloading } from '../logic/remoteLibrary';

interface RemoteDownloadEntryProps {
  songId: string;
  /** The device the song is on. */
  name: string;
}

/** "Download to this device" in the menu of a song of another device, and its progress. */
export const RemoteDownloadEntry: React.FC<RemoteDownloadEntryProps> = ({ songId, name }) => {
  const { t } = useTranslation();
  const download = useRemoteStatus()?.download ?? null;
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const mine = download?.id === songId ? download : null;
  const busy = asking || isDownloading(mine);
  const done = mine?.status === 'done' || mine?.status === 'present';

  const start = async () => {
    setError(null);
    setAsking(true);
    try {
      noteRemoteDownload(await remoteLibraryApi.download(songId));
    } catch (e: unknown) {
      setError(companionErrorText(t, e));
    } finally {
      setAsking(false);
    }
  };

  let secondary = t('melodiq.remote_library.download_desc', { name });
  if (done) secondary = t('melodiq.remote_library.downloaded');
  else if (mine && isDownloading(mine)) {
    secondary = t('melodiq.remote_library.downloading', { percent: downloadPercent(mine) });
  } else if (error || mine?.error) {
    secondary = t('melodiq.remote_library.download_failed', { reason: error ?? mine?.error });
  }

  return (
    <ListItemButton disabled={busy || done} onClick={() => void start()}>
      <ListItemIcon>
        <DownloadIcon />
      </ListItemIcon>
      <ListItemText primary={t('melodiq.remote_library.download_title')} secondary={secondary} />
    </ListItemButton>
  );
};
