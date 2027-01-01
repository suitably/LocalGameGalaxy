import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { type SongMeta } from '../db';
import { isOnThisDevice } from '../logic/localSongMeta';
import { useSongActions } from '../hooks/useSongActions';
import { useSongLibrary } from '../hooks/useSongLibrary';
import { YouTubeSearchDialog } from './YouTubeSearchDialog';
import { SongActionMenu } from './SongActionMenu';
import { RemoteSeparationEntry } from './RemoteSeparationEntry';
import { RemoteDownloadEntry } from './RemoteDownloadEntry';
import { SongPlaylistDialogs } from './SongPlaylistDialogs';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { songArchiveName, songArchiveUrl } from '../../../lib/companion/notesLibraryApi';
import { useServerRights } from '../../../lib/companion/useServerRights';

interface SongActionDialogsProps {
  selectedSongForQueue: SongMeta | null;
  queueDialogOpen: boolean;
  setQueueDialogOpen: (open: boolean) => void;

  isTVConnected: boolean;

  handleSelectSong: (song: SongMeta, forcePlay?: boolean) => void;
  addNext: (song: SongMeta) => void;
  addToQueue: (song: SongMeta) => void;
  refreshSongs: () => Promise<unknown>;

  setFeedbackMessage: (msg: string | null) => void;
  isClient?: boolean;
  clientRole?: string;
}

export const SongActionDialogs: React.FC<SongActionDialogsProps> = ({
  selectedSongForQueue: song,
  queueDialogOpen,
  setQueueDialogOpen,
  isTVConnected,
  handleSelectSong,
  addNext,
  addToQueue,
  refreshSongs,
  setFeedbackMessage,
  isClient,
  clientRole,
}) => {
  const { t } = useTranslation();
  const a = useSongActions({
    song,
    handleSelectSong,
    addNext,
    addToQueue,
    refreshSongs,
    setFeedbackMessage,
    setQueueDialogOpen,
    isClient,
  });
  const library = useSongLibrary();
  const rights = useServerRights();
  // a phone asks through the host, whose key counts
  const mayEdit = isClient || rights.allowSongEditing;
  const hasStems = a.hasVocals || !!song?.instrumentalAudio;
  const reload = useCallback(() => void refreshSongs(), [refreshSongs]);
  const openVideoSearch = () => {
    setQueueDialogOpen(false);
    a.setYouTubeSearchDialogOpen(true);
  };

  return (
    <>
      <SongActionMenu
        open={queueDialogOpen}
        onClose={() => setQueueDialogOpen(false)}
        songTitle={song?.title}
        songArtist={song?.artist}
        isClient={isClient}
        clientRole={clientRole}
        isTVConnected={isTVConnected}
        songSource={song?.source}
        hasVocals={a.hasVocals}
        isSeparating={a.isSeparating}
        isSyncing={a.isSyncing}
        canSync={a.canSync}
        separationProgress={a.activeSepJob?.progress || 0}
        separationFailure={a.separationFailure}
        onQueueOption={a.handleQueueOption}
        onAddToPlaylist={() => a.setPlaylistDialogOpen(true)}
        isFavorite={song ? library.isFavorite(song.id) : false}
        onToggleFavorite={song ? () => void library.toggleFavorite(song.id) : undefined}
        onChangeVideo={mayEdit ? openVideoSearch : undefined}
        onSeparateVocals={mayEdit || !hasStems ? a.handleSeparateVocalsClick : undefined}
        onFullSync={mayEdit ? a.handleFullSync : undefined}
        remoteSeparation={
          // the host asks its own server, for a song on it that has no stems yet
          queueDialogOpen &&
          song &&
          !isClient &&
          !hasStems &&
          !isOnThisDevice(song) &&
          !song.origin ? (
            <RemoteSeparationEntry key={song.id} songId={song.id} onDone={reload} />
          ) : undefined
        }
        download={
          song?.origin && !isClient ? (
            <RemoteDownloadEntry key={song.id} songId={song.id} name={song.origin.name} />
          ) : (
            // a phone gets no action, and neither the ones that would change the song
            song?.origin && <></>
          )
        }
        onDelete={a.handleDeleteSong}
        // a phone reaches the server only through the host, so only the host gets the plain link
        archive={
          song && !isClient && !isOnThisDevice(song) && !song.origin
            ? { url: songArchiveUrl(song.id), name: songArchiveName(song) }
            : undefined
        }
      />

      <YouTubeSearchDialog
        open={a.youTubeSearchDialogOpen}
        onClose={() => a.setYouTubeSearchDialogOpen(false)}
        initialQuery={song ? `${song.artist} ${song.title}` : ''}
        onSelectUrl={a.handleChangeVideoUrl}
      />

      <SongPlaylistDialogs
        playlists={a.playlists}
        selectOpen={a.playlistDialogOpen}
        onCloseSelect={() => a.setPlaylistDialogOpen(false)}
        onPick={a.handleAddToPlaylist}
        createOpen={a.createPlaylistDialogOpen}
        onOpenCreate={() => {
          a.setNewPlaylistName('');
          a.setCreatePlaylistDialogOpen(true);
        }}
        onCloseCreate={() => a.setCreatePlaylistDialogOpen(false)}
        name={a.newPlaylistName}
        onNameChange={a.setNewPlaylistName}
        onSubmit={a.handleCreatePlaylistSubmit}
      />

      <ConfirmDialog
        open={a.confirmDeleteOpen}
        title={t('melodiq.delete_song_title')}
        message={t('melodiq.delete_song_confirm', { title: song?.title, artist: song?.artist })}
        confirmColor="error"
        confirmText={t('melodiq.delete_btn')}
        onConfirm={a.executeDeleteSong}
        onCancel={() => a.setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={a.confirmReSeparateOpen}
        title={t('melodiq.re_separate_confirm_title')}
        message={t('melodiq.re_separate_confirm_desc')}
        confirmText={t('melodiq.re_separate_confirm_btn')}
        cancelText={t('common.cancel')}
        onConfirm={a.executeSeparateVocals}
        onCancel={() => a.setConfirmReSeparateOpen(false)}
      />

      <ConfirmDialog
        open={a.fullSyncConfirmOpen}
        title={t('melodiq.full_sync_confirm_title')}
        message={t('melodiq.full_sync_confirm_desc')}
        confirmText={t('melodiq.start_sync')}
        cancelText={t('common.cancel')}
        onConfirm={a.confirmFullSync}
        onCancel={() => a.setFullSyncConfirmOpen(false)}
      />
    </>
  );
};
