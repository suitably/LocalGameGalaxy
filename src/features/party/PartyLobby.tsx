import React from 'react';
import { Box, Container, Paper } from '@mui/material';
import { PartyGamePickerModal } from './components/PartyGamePickerModal';
import { EditPlayerNameDialog, EditRoomCodeDialog } from './components/PartySettingsDialogs';
import { PartyActiveGameBanner } from './components/PartyActiveGameBanner';
import { PartyEncryptedRoomNotice } from './components/PartyEncryptedRoomNotice';
import { PartyPendingGame } from './components/PartyPendingGame';
import { PartyRoomHeader } from './components/PartyRoomHeader';
import { PartyRemovedNotice } from './components/PartyRemovedNotice';
import { PartyGuestStatus } from './components/PartyGuestStatus';
import { PartyNamePrompt } from './components/PartyNamePrompt';
import { PartyRoomOptions } from './components/PartyRoomOptions';
import { PartyStartBar } from './components/PartyStartBar';
import { PartyShareCard } from './components/PartyShareCard';
import { PartyHostHandover } from './components/PartyHostHandover';
import { PartyDirectLinkCard } from './components/PartyDirectLinkCard';
import { PartyPlayedTonightCard } from './components/PartyPlayedTonightCard';
import { PartyPlayerRoster } from './components/PartyPlayerRoster';
import { usePartyLobbyController } from './hooks/usePartyLobbyController';
import { PartyRoomNotices } from '../../modules/party';

interface PartyLobbyProps {
  initialRoomId?: string;
}

export const PartyLobby: React.FC<PartyLobbyProps> = ({ initialRoomId }) => {
  const lobby = usePartyLobbyController(initialRoomId);
  const {
    editRoomOpen,
    setEditRoomOpen,
    customRoomInput,
    setCustomRoomInput,
    editNameOpen,
    setEditNameOpen,
    editNameInput,
    setEditNameInput,
    pickerOpen,
    setPickerOpen,
    handleSaveName,
    handleSaveCustomRoom,
    handlePickGame,
  } = lobby;

  const invitation = <PartyShareCard lobby={lobby} />;

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        pt: { xs: 1.5, sm: 3 },
        // At most the strip `StartGameBar` covers below itself.
        pb: 1.5,
        px: { xs: 1, sm: 2 },
      }}
    >
      <Container
        maxWidth="md"
        disableGutters
        // Full height, so the start bar is at the bottom of a short page too.
        sx={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}
      >
        <Paper
          elevation={0}
          sx={{
            p: { xs: 2, sm: 3.5 },
            borderRadius: 3,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          {lobby.removed ? (
            <PartyRemovedNotice lobby={lobby} />
          ) : (
            <>
              <PartyRoomNotices roomId={lobby.roomId} showHostAway={false} />
              <PartyEncryptedRoomNotice roomId={lobby.roomId} />
              <PartyRoomHeader lobby={lobby} />
              <PartyActiveGameBanner lobby={lobby} />
              <PartyGuestStatus lobby={lobby} />
              <PartyDirectLinkCard roomId={lobby.roomId} isHost={lobby.amIHost} />
              <PartyNamePrompt lobby={lobby} />
              <PartyPendingGame lobby={lobby} />
              {/* The host needs the invitation first; a guest is already in. */}
              {lobby.amIHost && invitation}
              <PartyPlayerRoster lobby={lobby} />
              {!lobby.amIHost && invitation}
              <PartyHostHandover lobby={lobby} />
              <PartyPlayedTonightCard roomId={lobby.roomId} />
              <PartyRoomOptions lobby={lobby} />
            </>
          )}
        </Paper>
        <Box flexGrow={1} />
        {!lobby.removed && <PartyStartBar lobby={lobby} />}

        <EditPlayerNameDialog
          open={editNameOpen}
          onClose={() => setEditNameOpen(false)}
          value={editNameInput}
          onChange={setEditNameInput}
          onSave={handleSaveName}
        />

        <EditRoomCodeDialog
          open={editRoomOpen}
          onClose={() => setEditRoomOpen(false)}
          value={customRoomInput}
          onChange={setCustomRoomInput}
          onSave={handleSaveCustomRoom}
        />

        <PartyGamePickerModal
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelectGame={handlePickGame}
        />
      </Container>
    </Box>
  );
};
