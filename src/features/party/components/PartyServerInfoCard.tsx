/**
 * Companion server connection info (host only) [ID: COMP-PARTY-SERVER-INFO-CARD]
 */
import React from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
import DnsRoundedIcon from '@mui/icons-material/DnsRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { settingsPath } from '../../../lib/settingsRoutes';
import { isShareableRelayUrl } from '../../../lib/shareableRelay';

export const PartyServerInfoCard: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { serverUrl, isServerActive, amIHost } = lobby;
  // A localhost address is the untouched default (or a server guests cannot reach),
  // so the room runs over the default relay and the card must say so.
  const usesOwnServer = isServerActive && isShareableRelayUrl(serverUrl);
  return (
    <>
      {/* Backend / Server URL Connection Info Card (Host Only) */}
      {amIHost && (
        <Card
          variant="outlined"
          sx={{
            px: 2,
            py: 1.2,
            mb: 2,
            borderRadius: 3,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            // Large text: the button moves below the address instead of covering it.
            flexWrap: 'wrap',
            gap: 1,
            bgcolor: 'action.selected',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box display="flex" alignItems="center" gap={1} minWidth={0} mr={1}>
            <DnsRoundedIcon fontSize="small" color={usesOwnServer ? 'success' : 'action'} />
            <Box minWidth={0}>
              <Typography variant="caption" color="text.secondary" display="block">
                {t('party.backendUrlLabel')}
              </Typography>
              <Typography variant="body2" fontWeight={700} noWrap>
                {usesOwnServer ? serverUrl : t('party.defaultCloudRelay')}
              </Typography>
            </Box>
          </Box>
          <Button
            size="small"
            variant="text"
            startIcon={<SettingsRoundedIcon />}
            onClick={() => navigate(settingsPath({ kind: 'app', section: 'connectivity' }))}
            sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
          >
            {t('party.manageBackend')}
          </Button>
        </Card>
      )}
    </>
  );
};
