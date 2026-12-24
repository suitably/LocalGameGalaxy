/**
 * Players in the room [ID: COMP-PARTY-PLAYER-ROSTER]
 */
import React from 'react';
import { alpha, Box, Button, Chip, Tooltip, Typography } from '@mui/material';
import { EmptyState } from '../../../components/common/EmptyState';
import StarsRoundedIcon from '@mui/icons-material/StarsRounded';
import VolunteerActivismRoundedIcon from '@mui/icons-material/VolunteerActivismRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PersonRemoveRoundedIcon from '@mui/icons-material/PersonRemoveRounded';
import { useTranslation } from 'react-i18next';
import { playerColor, universalPartyManager } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';

export const PartyPlayerRoster: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { setEditNameOpen, setEditNameInput, players, amIHost, removePlayer } = lobby;
  const me = players.find((p) => p.id === universalPartyManager.getMyPlayerId());
  return (
    <>
      {/* Connected Players Roster */}
      <Box mb={2}>
        <Box
          display="flex"
          flexWrap="wrap"
          justifyContent="space-between"
          alignItems="center"
          columnGap={1}
          mb={1}
        >
          <Typography variant="subtitle2" color="text.secondary" fontWeight={700}>
            {t('party.connectedPlayers')} ({players.length})
          </Typography>
          {me && (
            <Button
              size="small"
              startIcon={<EditRoundedIcon />}
              onClick={() => {
                setEditNameInput(me.name);
                setEditNameOpen(true);
              }}
              sx={{ minHeight: 44 }}
            >
              {t('party.editNameTooltip')}
            </Button>
          )}
        </Box>
        {lobby.stammtisch.isStammtisch && !lobby.stammtisch.othersHere && (
          <Typography variant="body2" color="text.secondary" mb={1}>
            {t('party.stammtisch.waiting')}
          </Typography>
        )}

        <Box display="flex" flexWrap="wrap" gap={1.5}>
          {players.map((p) => {
            const isMe = p.id === universalPartyManager.getMyPlayerId();
            return (
              <Chip
                key={p.id}
                avatar={
                  <PlayerAvatar
                    name={p.name}
                    color={playerColor(p)}
                    sx={{ color: 'text.primary' }}
                  />
                }
                label={
                  <Box component="span" display="inline-flex" alignItems="center" gap={0.6}>
                    <Typography variant="body2" fontWeight={isMe ? 800 : 600} component="span">
                      {p.name} {isMe ? `(${t('common.you')})` : ''}
                    </Typography>
                    {lobby.stammtisch.isAway(p.id) && (
                      <Typography variant="caption" color="text.secondary" component="span">
                        {t('party.stammtisch.away')}
                      </Typography>
                    )}
                    {p.isHost && <StarsRoundedIcon sx={{ color: 'warning.main', fontSize: 18 }} />}
                    {p.helpers && (
                      <Tooltip title={t('party.help.badge')}>
                        <VolunteerActivismRoundedIcon
                          sx={{ color: 'primary.text', fontSize: 18 }}
                        />
                      </Tooltip>
                    )}
                    {p.spectator && (
                      <Tooltip title={t('party.spectatorBadge')}>
                        <VisibilityRoundedIcon sx={{ color: 'text.secondary', fontSize: 18 }} />
                      </Tooltip>
                    )}
                  </Box>
                }
                onDelete={!isMe && amIHost ? () => removePlayer(p.id) : undefined}
                deleteIcon={
                  <Tooltip title={t('party.removePlayer')}>
                    <PersonRemoveRoundedIcon fontSize="small" />
                  </Tooltip>
                }
                variant="outlined"
                sx={{
                  p: 2,
                  py: 2.5,
                  borderRadius: 3,
                  borderColor: isMe ? 'primary.main' : p.isHost ? 'secondary.main' : 'divider',
                  borderWidth: isMe ? 2 : 1,
                  bgcolor: (theme) =>
                    isMe
                      ? alpha(theme.palette.primary.main, 0.1)
                      : theme.palette.background.default,
                  boxShadow: 'none',
                  opacity: lobby.stammtisch.isAway(p.id) ? 0.55 : 1,
                }}
              />
            );
          })}

          {players.length === 0 && <EmptyState dense message={t('party.waitingForGuests')} />}
        </Box>
      </Box>
    </>
  );
};
