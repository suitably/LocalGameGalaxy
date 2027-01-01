import React, { useEffect, useReducer } from 'react';
import { Alert, Box, Divider, Paper, Typography } from '@mui/material';
import LibraryIcon from '@mui/icons-material/LibraryMusicRounded';
import { useTranslation } from 'react-i18next';
import { settingsCardSx } from '../../../../components/settings/settingsStyles';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { onServerConnectionChanged } from '../../../../lib/companion/companionSettingsEvents';
import { useLibraryShare } from './useLibraryShare';
import { useLibraryPull } from './useLibraryPull';
import { useCopyrightNote } from '../../../../hooks/useCopyrightNote';
import { useSettingsHighlight } from '../../hooks/useSettingsHighlight';
import { LibraryShareGive } from './LibraryShareGive';
import { LibraryPullConnect } from './LibraryPullConnect';
import { LibraryPullList } from './LibraryPullList';
import { LibraryStemOffers } from './LibraryStemOffers';
import { MyDevices } from './MyDevices';
import { PairingNotice } from './PairingNotice';
import { AnnounceSwitch } from './AnnounceSwitch';
import { AutoSeparationSection } from './AutoSeparationSection';

/**
 * Library sharing between two companion servers on one network (ADR-0015 decision 4): this
 * server shares with one device, or copies chosen items from another server's share.
 * Hidden when the server has no share routes or this key may not manage it.
 */
const LibraryShareContent: React.FC<{ highlighted?: boolean }> = ({ highlighted }) => {
  const { t } = useTranslation();
  const share = useLibraryShare();
  const pull = useLibraryPull();
  const note = useCopyrightNote();
  const shown = Boolean(share.status || pull.status);
  // The card appears only once the server answered: scroll to it then.
  useSettingsHighlight(highlighted ? 'library-share' : undefined, [shown]);
  if (!share.status && !pull.status) return null;

  const error = share.error ?? pull.error;
  return (
    <Paper id="settings-section-library-share" tabIndex={-1} sx={settingsCardSx}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
        <LibraryIcon color="primary" sx={{ fontSize: 28 }} />
        <Typography variant="h6" fontWeight={700}>
          {t('server.library_share.title')}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('server.library_share.desc')}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {share.status && (
        <>
          <LibraryShareGive
            share={share}
            onOpen={(remember) => note.guard(() => void share.open(remember))}
          />
          <AnnounceSwitch />
          <MyDevices joinedAt={share.status.peer?.since} sharing={share.status.active} />
        </>
      )}
      {share.status && pull.status && <Divider sx={{ my: 3 }} />}
      {pull.status && <PairingNotice connected={pull.status.connected} />}
      {pull.status &&
        (pull.status.connected ? (
          <>
            <LibraryStemOffers
              pull={pull}
              onStart={(requests) => note.guard(() => void pull.startRequests(requests))}
            />
            <LibraryPullList
              pull={pull}
              onStart={() => note.guard(() => void pull.start())}
              onTakeLyrics={(requests) => note.guard(() => void pull.startRequests(requests))}
            />
          </>
        ) : (
          <LibraryPullConnect
            busy={pull.busy}
            awayCount={pull.awayCount}
            onConnect={pull.connect}
            onConnectRemembered={pull.connectRemembered}
          />
        ))}

      {pull.status && <AutoSeparationSection reloadKey={pull.status.connected} />}

      <ConfirmDialog
        open={note.open}
        title={t('server.library_share.note_title')}
        message={t('server.library_share.note_text')}
        confirmText={t('server.library_share.note_confirm')}
        onConfirm={note.confirm}
        onCancel={note.cancel}
      />
    </Paper>
  );
};

/** Code, list and selection belong to one server: another connection starts the card afresh. */
export const LibraryShareCard: React.FC<{ highlighted?: boolean }> = ({ highlighted }) => {
  const [connection, startAfresh] = useReducer((count: number) => count + 1, 0);
  useEffect(() => onServerConnectionChanged(startAfresh), []);
  return <LibraryShareContent key={connection} highlighted={highlighted} />;
};
