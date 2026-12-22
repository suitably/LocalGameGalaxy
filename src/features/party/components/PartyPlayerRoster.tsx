/**
 * Players in the room [ID: COMP-PARTY-PLAYER-ROSTER]
 */
import React from 'react';
import { alpha, Box, Chip, FormControlLabel, Switch, Tooltip, Typography } from '@mui/material';
import { EmptyState } from '../../../components/common/EmptyState';
import StarsRoundedIcon from '@mui/icons-material/StarsRounded';
import VolunteerActivismRoundedIcon from '@mui/icons-material/VolunteerActivismRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PersonRemoveRoundedIcon from '@mui/icons-material/PersonRemoveRounded';
import { useTranslation } from 'react-i18next';
import { universalPartyManager } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { transitionOf } from '../../../lib/motion';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { onHover } from '../../../lib/hover';

export const PartyPlayerRoster: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { setEditNameOpen, setEditNameInput, players, amIHost, removePlayer, setWatching } = lobby;
  const { setAcceptHelp } = lobby;
  const me = players.find((p) => p.id === universalPartyManager.getMyPlayerId());
  return (
    <>
      {/* Connected Players Roster */}
      <Box mb={3.5}>
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          flexDirection={{ xs: 'column', sm: 'row' }}
          columnGap={1}
          mb={1.5}
        >
          <Typography variant="subtitle2" color="text.secondary" fontWeight={700}>
            {t('party.connectedPlayers')} ({players.length})
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t('party.stayConnectedHint')}
          </Typography>
        </Box>

        <Box display="flex" flexWrap="wrap" gap={1.5}>
          {players.map((p) => {
            const isMe = p.id === universalPartyManager.getMyPlayerId();
            return (
              <Chip
                key={p.id}
                avatar={
                  <PlayerAvatar
                    name={p.name}
                    color={p.avatarColor}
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
                onDelete={
                  isMe
                    ? () => {
                        setEditNameInput(p.name);
                        setEditNameOpen(true);
                      }
                    : amIHost
                      ? () => removePlayer(p.id)
                      : undefined
                }
                deleteIcon={
                  isMe ? (
                    <Tooltip title={t('party.editNameTooltip')}>
                      <EditRoundedIcon fontSize="small" sx={{ color: 'primary.text' }} />
                    </Tooltip>
                  ) : amIHost ? (
                    <Tooltip title={t('party.removePlayer')}>
                      <PersonRemoveRoundedIcon fontSize="small" />
                    </Tooltip>
                  ) : undefined
                }
                onClick={
                  isMe
                    ? () => {
                        setEditNameInput(p.name);
                        setEditNameOpen(true);
                      }
                    : undefined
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
                  cursor: isMe ? 'pointer' : 'default',
                  opacity: lobby.stammtisch.isAway(p.id) ? 0.55 : 1,
                  transition: transitionOf(['background-color', 'border-color', 'box-shadow']),
                  ...onHover(
                    isMe
                      ? {
                          bgcolor: (theme) => alpha(theme.palette.primary.main, 0.16),
                        }
                      : {},
                    {
                      bgcolor: (theme) =>
                        isMe
                          ? alpha(theme.palette.primary.main, 0.1)
                          : theme.palette.background.default,
                    },
                  ),
                }}
              />
            );
          })}

          {players.length === 0 && <EmptyState dense message={t('party.waitingForGuests')} />}
        </Box>

        {me && !me.spectator && (
          <FormControlLabel
            sx={{ mt: 1.5, display: 'flex' }}
            control={
              <Switch
                checked={Boolean(me.helpers)}
                onChange={(e) => setAcceptHelp(e.target.checked)}
              />
            }
            label={
              <Typography variant="body2">
                {t('party.help.accept')}
                <Typography variant="caption" color="text.secondary" component="span" ml={1}>
                  {t('party.help.acceptHint')}
                </Typography>
              </Typography>
            }
          />
        )}

        {me && (
          <FormControlLabel
            sx={{ mt: 1.5 }}
            control={
              <Switch
                checked={Boolean(me.spectator)}
                onChange={(e) => setWatching(e.target.checked)}
              />
            }
            label={
              <Typography variant="body2">
                {t('party.watchOnly')}
                <Typography variant="caption" color="text.secondary" component="span" ml={1}>
                  {t('party.watchOnlyHint')}
                </Typography>
              </Typography>
            }
          />
        )}
      </Box>
    </>
  );
};
