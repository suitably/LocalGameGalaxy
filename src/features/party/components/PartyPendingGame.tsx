/**
 * The chosen game, which the host starts in `PartyStartBar` once everybody joined [ID: COMP-PARTY-PENDING-GAME]
 */
import React from 'react';
import { Box, Button, Typography, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { AreaSymbol } from '../../../components/brand/AreaSymbol';
import { entryColor, partyEntry } from '../../../lib/catalog/views';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { partyGameTitle } from '../logic/partyGameTitles';

export const PartyPendingGame: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const { pendingLaunch, amIHost, setPickerOpen } = lobby;
  if (!pendingLaunch || !amIHost) return null;
  const entry = partyEntry(pendingLaunch.gameType, pendingLaunch.gameId);

  return (
    <Box display="flex" alignItems="center" gap={1} mb={1.5}>
      {entry && (
        <AreaSymbol
          area={entry.area}
          color={entryColor(entry)}
          cut={theme.palette.background.paper}
          size={24}
        />
      )}
      <Box flex={1} minWidth={0}>
        <Typography variant="caption" color="text.secondary" component="p">
          {t('party.pending_game_label')}
        </Typography>
        <Typography variant="subtitle1" fontWeight={800} lineHeight={1.3}>
          {partyGameTitle(t, pendingLaunch.gameType, pendingLaunch.gameId)}
        </Typography>
      </Box>
      <Button onClick={() => setPickerOpen(true)} sx={{ minHeight: 44, flexShrink: 0 }}>
        {t('party.pending_game_other')}
      </Button>
    </Box>
  );
};
