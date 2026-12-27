import React from 'react';
import { Avatar, Box, Chip, MenuItem, Select, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { initialOf } from '../../../../lib/utils/initials';
import { usePartyRoomPlayers } from '../../../../modules/party';
import { useWebRTC } from '../../audio/webRTCContextCore';
import { useClientRoles } from '../../hooks/useClientRoles';
import { connectionRoster } from '../../logic/connectionRoster';
import type { ClientRole } from '../../types';
import { piecePalette } from '../../../../lib/themeTokens';
import { singerColor } from '../../logic/singerColor';

const ROLES: ClientRole[] = ['admin', 'queue_manager', 'queue_contributor', 'guest'];

/** Players of the room and connected phones, with the Melodiq role of each phone. */
export const ConnectedPhones: React.FC<{ room: string }> = ({ room }) => {
  const { t } = useTranslation();
  const { peers } = useWebRTC();
  const { members, myId } = usePartyRoomPlayers(room);
  const { getRole, setRole } = useClientRoles();
  const entries = connectionRoster(members, peers, myId);

  return (
    <Box>
      <Typography variant="subtitle2" color="text.secondary" fontWeight={700} mb={1}>
        {t('party.connectedPlayers')} ({entries.length})
      </Typography>
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
        {entries.map(({ key, name, hue, isMe, roleId }) => (
          <Box
            component="li"
            key={key}
            sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 52 }}
          >
            <Chip
              avatar={
                <Avatar
                  sx={
                    hue === undefined
                      ? undefined
                      : { bgcolor: singerColor(hue), color: piecePalette.contrastText }
                  }
                >
                  {initialOf(name)}
                </Avatar>
              }
              label={isMe ? `${name} (${t('common.you')})` : name}
              sx={{ minWidth: 0 }}
            />
            <Box sx={{ flex: 1 }} />
            {roleId ? (
              <Select
                size="small"
                value={getRole(roleId)}
                onChange={(e) => setRole(roleId, e.target.value as ClientRole)}
                inputProps={{ 'aria-label': t('melodiq.connect.role_of', { name }) }}
              >
                {ROLES.map((role) => (
                  <MenuItem key={role} value={role}>
                    {t(`melodiq.setup.role_${role}`)}
                  </MenuItem>
                ))}
              </Select>
            ) : (
              !isMe && (
                <Typography variant="caption" color="text.secondary">
                  {t('melodiq.connect.in_room_only')}
                </Typography>
              )
            )}
          </Box>
        ))}
      </Box>
    </Box>
  );
};
