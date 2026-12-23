/**
 * What nobody needs while people join, folded away at the end of the lobby [ID: COMP-PARTY-ROOM-OPTIONS]
 */
import React, { useState } from 'react';
import { Box, Button, Collapse } from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { useTranslation } from 'react-i18next';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { PartySeatSwitches } from './PartySeatSwitches';
import { PartyServerInfoCard } from './PartyServerInfoCard';
import { PartyStammtischCard } from './PartyStammtischCard';

export const PartyRoomOptions: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Box mt={2}>
      <Button
        fullWidth
        color="inherit"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        endIcon={<ExpandMoreRoundedIcon sx={{ transform: open ? 'rotate(180deg)' : 'none' }} />}
        sx={{ minHeight: 44, justifyContent: 'space-between' }}
      >
        {t('party.roomOptions')}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Box pt={1}>
          <PartyStammtischCard lobby={lobby} />
          <PartyServerInfoCard lobby={lobby} />
          <PartySeatSwitches lobby={lobby} />
        </Box>
      </Collapse>
    </Box>
  );
};
