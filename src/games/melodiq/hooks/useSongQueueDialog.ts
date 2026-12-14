import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type SongMeta } from '../db';

/** State of the "add to queue" dialog opened by long-pressing a song (not allowed for guests). */
export function useSongQueueDialog(
  isGuest: boolean,
  setFeedbackMessage: (msg: string | null) => void,
) {
  const { t } = useTranslation();
  const [selectedSongForQueue, setSelectedSongForQueue] = useState<SongMeta | null>(null);
  const [queueDialogOpen, setQueueDialogOpen] = useState(false);

  const handleSongLongPress = (song: SongMeta) => {
    if (isGuest) {
      setFeedbackMessage(t('melodiq.guest_cannot_queue'));
      return;
    }
    setSelectedSongForQueue(song);
    setQueueDialogOpen(true);
  };

  return { selectedSongForQueue, queueDialogOpen, setQueueDialogOpen, handleSongLongPress };
}
