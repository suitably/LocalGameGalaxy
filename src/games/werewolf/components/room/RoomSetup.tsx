/**
 * Host's setup of a Werewolf room game: narrator mode and the roles to deal
 * [ID: GAME-WEREWOLF-ROOM-SETUP]
 */
import React, { useState } from 'react';
import { Alert, Checkbox, FormControlLabel, Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { Role, RoleDefinition } from '../../logic/types';
import {
  MIN_ROOM_PLAYERS,
  ROOM_ROLES,
  seatedPlayers,
  type RoomSeat,
} from '../../logic/werewolfRoom';
import { SETUP_CARD_PADDING } from '../../../../modules/player-management';
import { useWerewolfSetup } from '../../hooks/useWerewolfSetup';
import { RoleSelectionGrid } from '../setup/RoleSelectionGrid';
import { RoleDescriptionDialog } from '../setup/RoleDescriptionDialog';
import { WerewolfCountStepper } from '../setup/WerewolfCountStepper';
import { StartGameBar } from '../../../../components/games/StartGameBar';

interface Props {
  roster: RoomSeat[];
  hostId: string;
  onStart: (roles: Role[], narrator: boolean) => void;
}

export const RoomSetup: React.FC<Props> = ({ roster, hostId, onStart }) => {
  const { t } = useTranslation();
  const [narrator, setNarrator] = useState(false);
  const [info, setInfo] = useState<RoleDefinition | null>(null);
  const seats = seatedPlayers(roster, hostId, narrator);
  const setup = useWerewolfSetup(seats, [], (roles) => onStart(roles, narrator), ROOM_ROLES);
  const tooFew = seats.length < MIN_ROOM_PLAYERS;

  return (
    <>
      <Paper variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
        <Typography variant="h6" gutterBottom>
          {t('games.werewolf.room.players', { count: seats.length })}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {seats.map((p) => p.name).join(', ')}
        </Typography>
        <FormControlLabel
          control={<Checkbox checked={narrator} onChange={(e) => setNarrator(e.target.checked)} />}
          label={t('games.werewolf.room.narrator_only')}
        />
        {tooFew && (
          <Alert severity="info" sx={{ mt: 1 }}>
            {t('games.werewolf.room.too_few', { count: MIN_ROOM_PLAYERS })}
          </Alert>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
        {setup.tooManyRoles && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t('games.werewolf.ui.too_many_roles')}
          </Alert>
        )}
        {setup.tooManyWerewolves && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {t('games.werewolf.ui.too_many_werewolf_roles')}
          </Alert>
        )}
        <WerewolfCountStepper
          value={setup.numWerewolves}
          playerCount={seats.length}
          customRoles={[]}
          onChange={setup.setNumWerewolves}
          onShowInfo={setInfo}
        />
        <RoleSelectionGrid
          customRoles={[]}
          enabledRoles={setup.enabledRoles}
          onToggle={setup.toggleRole}
          onShowInfo={setInfo}
          only={ROOM_ROLES}
        />
      </Paper>

      <RoleDescriptionDialog role={info} onClose={() => setInfo(null)} />

      <StartGameBar
        label={t('common.start')}
        color="primary"
        disabled={tooFew || setup.tooManyRoles || setup.tooManyWerewolves}
        onClick={setup.handleStart}
      />
    </>
  );
};
