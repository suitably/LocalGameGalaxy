import { Box, DialogContent, LinearProgress, Tab, Tabs, Typography } from '@mui/material';
import ServerIcon from '@mui/icons-material/CloudOutlined';
import DeviceIcon from '@mui/icons-material/DevicesRounded';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NotesDialogFrame } from '../../components/NotesDialogFrame';
import { useCatalogSearch, type CatalogSearchState } from '../useCatalogSearch';
import { useScoreCatalog } from '../useScoreCatalog';
import type { LoadOutcome } from '../useSongLoads';
import type { StageSongState } from '../useStageSong';
import { DeviceTab } from './DeviceTab';
import { ScoreLibraryList } from './ScoreLibraryList';
import { useIsPhone } from '../../../../hooks/useBreakpoint';
import { ErrorAlert } from '../../components/ErrorAlert';

interface SongPickerProps {
  open: boolean;
  onClose: () => void;
  state: StageSongState;
}

/** Where the songs come from: this device (built-in songs too), or the server's shared library. */
type PickerTab = 'server' | 'device';

export function SongPicker({ open, onClose, state }: SongPickerProps) {
  const { t } = useTranslation();
  // the tab the player picked, and the search, outlive the dialog
  const [picked, setPicked] = useState<PickerTab | null>(null);
  const search = useCatalogSearch();
  // a phone gets the whole screen for search, filters and results
  const fullScreen = useIsPhone();
  const close = () => {
    // the next visit opens on the server's songs only when it answers (#1379)
    setPicked((tab) => (tab === 'server' ? null : tab));
    onClose();
  };
  return (
    <NotesDialogFrame
      open={open}
      onClose={close}
      title={t('games.melodiq_notes.stage.song_pick')}
      maxWidth="sm"
      fullScreen={fullScreen}
    >
      <PickerBody
        onClose={close}
        state={state}
        picked={picked}
        onPick={setPicked}
        search={search}
      />
    </NotesDialogFrame>
  );
}

interface PickerBodyProps extends Omit<SongPickerProps, 'open'> {
  picked: PickerTab | null;
  onPick: (tab: PickerTab) => void;
  search: CatalogSearchState;
}

/** Mounted while the dialog is open, so every visit asks the server anew. */
function PickerBody({ onClose, state, picked, onPick, search }: PickerBodyProps) {
  const { t } = useTranslation();
  const k = (key: string, opts?: Record<string, unknown>) =>
    t(`games.melodiq_notes.stage.${key}`, opts ?? {});
  const server = useScoreCatalog();
  const tab = picked ?? (server.usable ? 'server' : 'device');
  // stays open when loading fails (the error below is seen) or another song was tapped meanwhile
  const closeIfLoaded = (load: Promise<LoadOutcome>) =>
    void load.then((outcome) => {
      if (outcome === 'shown') onClose();
    });
  return (
    <>
      <Tabs value={tab} onChange={(_, v: PickerTab) => onPick(v)} variant="fullWidth">
        <Tab value="device" icon={<DeviceIcon />} iconPosition="start" label={k('tab_device')} />
        <Tab value="server" icon={<ServerIcon />} iconPosition="start" label={k('tab_server')} />
      </Tabs>
      <DialogContent sx={{ minHeight: 320 }}>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.5 }}>
          {k(tab === 'server' ? 'scope_server' : 'scope_device')}
        </Typography>
        {tab === 'server' && (
          <ScoreLibraryList
            server={server}
            search={search}
            onPlay={(item) => closeIfLoaded(state.loadCatalogScore(item))}
            onPlayKaraoke={(song) => closeIfLoaded(state.loadKaraoke(song))}
          />
        )}
        {tab === 'device' && (
          <DeviceTab
            onOpenFile={(file) => closeIfLoaded(state.loadFile(file))}
            onPlay={(song) => closeIfLoaded(state.loadDeviceSong(song))}
            onPlayBuiltIn={(song) => closeIfLoaded(state.loadExample(song.title, song.xmlContent))}
          />
        )}
        <ErrorAlert
          error={state.error}
          messageKey="load_error"
          onClose={state.clearError}
          sx={{ mt: 2 }}
        />
      </DialogContent>
      {/* below the scrolling list, so it shows wherever the song was tapped */}
      {state.loadingTitle !== null && (
        <Box role="status" sx={{ flexShrink: 0 }}>
          <LinearProgress aria-hidden />
          <Typography variant="body2" noWrap sx={{ px: 3, py: 1 }}>
            {k('song_loading', { title: state.loadingTitle })}
          </Typography>
        </Box>
      )}
    </>
  );
}
