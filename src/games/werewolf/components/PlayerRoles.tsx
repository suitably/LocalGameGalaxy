/**
 * Every player's role, shown once a game is over, on one device and in a room
 * [ID: GAME-WEREWOLF-PLAYER-ROLES]
 */
import React from 'react';
import { List, ListItem, ListItemIcon, ListItemText, Paper } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { roleLabel } from '../logic/roleLabel';
import type { Player, Role, RoleDefinition } from '../logic/types';
import { RoleIcon } from './RoleIcon';

interface PlayerRolesProps {
  players: Pick<Player, 'id' | 'name' | 'isAlive'>[];
  /** By player id. */
  roles: Record<string, Role>;
  /** Own roles and what was changed in the role editor; the room game has none. */
  customRoles?: RoleDefinition[];
}

export const PlayerRoles: React.FC<PlayerRolesProps> = ({ players, roles, customRoles = [] }) => {
  const { t } = useTranslation();
  return (
    <Paper variant="outlined" sx={{ mb: 2, textAlign: 'left' }}>
      <List dense aria-label={t('games.werewolf.all_roles')}>
        {players.map(({ id, name, isAlive }) => (
          <ListItem key={id}>
            <ListItemIcon>
              <RoleIcon
                icon={customRoles.find((r) => r.id === roles[id])?.icon ?? roles[id]}
                fontSize="1.5rem"
              />
            </ListItemIcon>
            <ListItemText
              primary={name}
              secondary={roleLabel(roles[id], customRoles, t).name}
              sx={{ overflowWrap: 'anywhere' }}
              slotProps={{
                primary: isAlive
                  ? undefined
                  : { color: 'text.secondary', sx: { textDecoration: 'line-through' } },
              }}
            />
          </ListItem>
        ))}
      </List>
    </Paper>
  );
};
