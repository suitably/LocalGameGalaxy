import React, { useState } from 'react';
import { Box, Button, Card, Typography, Alert, Dialog } from '@mui/material';
import SettingsIcon from '@mui/icons-material/SettingsRounded';
import { useTranslation } from 'react-i18next';
import type { Role, RoleDefinition } from '../logic/types';
import { RoleEditor } from './RoleEditor';
import { RoleSelectionGrid } from './setup/RoleSelectionGrid';
import { RoleDescriptionDialog } from './setup/RoleDescriptionDialog';
import { WerewolfCountStepper } from './setup/WerewolfCountStepper';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import { MAX_PLAYERS, MIN_PLAYERS } from '../logic/setupRules';
import { useWerewolfSetup } from '../hooks/useWerewolfSetup';
import {
  PlayerManagerCard,
  SETUP_CARD_PADDING,
  type LobbyPlayerItem,
} from '../../../modules/player-management';
import { dialogName } from '../../../lib/a11y';
import { StartGameBar } from '../../../components/games/StartGameBar';

interface GameSetupProps {
  players: LobbyPlayerItem[];
  customRoles: RoleDefinition[];
  onAddPlayer: (name: string) => boolean;
  onRemovePlayer: (name: string) => void;
  onRenamePlayer: (index: number, name: string) => void;
  onStartGame: (roles: Role[]) => void;
  onSaveCustomRoles: (roles: RoleDefinition[]) => void;
}

export const GameSetup: React.FC<GameSetupProps> = ({
  players,
  customRoles = [],
  onAddPlayer,
  onRemovePlayer,
  onRenamePlayer,
  onStartGame,
  onSaveCustomRoles,
}) => {
  const { t } = useTranslation();
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [selectedRoleForDesc, setSelectedRoleForDesc] = useState<RoleDefinition | null>(null);
  const {
    enabledRoles,
    numWerewolves,
    setNumWerewolves,
    toggleRole,
    handleStart,
    tooManyRoles,
    tooManyWerewolves,
    packMatchesOthers,
  } = useWerewolfSetup(players, customRoles, onStartGame);

  const enoughPlayers = players.length >= MIN_PLAYERS;

  return (
    <>
      <PlayerManagerCard
        players={players}
        onAddPlayer={onAddPlayer}
        onRemovePlayer={onRemovePlayer}
        onRenamePlayer={onRenamePlayer}
        minPlayers={MIN_PLAYERS}
        maxPlayers={MAX_PLAYERS}
      />

      <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
        <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
          <Typography variant="h6">{t('games.werewolf.ui.roles_title')}</Typography>
          <Button startIcon={<SettingsIcon />} size="small" onClick={() => setIsEditorOpen(true)}>
            {t('games.werewolf.editor.title')}
          </Button>
        </Box>
        <Typography variant="body2" sx={{ mb: 2 }}>
          {t('games.werewolf.ui.select_roles_hint')}
        </Typography>

        {tooManyRoles && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t('games.werewolf.ui.too_many_roles')}
          </Alert>
        )}

        {tooManyWerewolves && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {t('games.werewolf.ui.too_many_werewolf_roles')}
          </Alert>
        )}

        {enoughPlayers && packMatchesOthers && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {t('games.werewolf.ui.werewolves_match_others')}
          </Alert>
        )}

        <WerewolfCountStepper
          value={numWerewolves}
          playerCount={players.length}
          customRoles={customRoles}
          onChange={setNumWerewolves}
          onShowInfo={setSelectedRoleForDesc}
        />

        <RoleSelectionGrid
          customRoles={customRoles}
          enabledRoles={enabledRoles}
          onToggle={toggleRole}
          onShowInfo={setSelectedRoleForDesc}
        />
      </Card>

      <Dialog
        open={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        fullScreen
        slotProps={{ paper: dialogName(t('games.werewolf.editor.title')) }}
      >
        <RoleEditor
          customRoles={customRoles}
          defaultRoles={DEFAULT_ROLES}
          onSaveRoles={onSaveCustomRoles}
          onClose={() => setIsEditorOpen(false)}
        />
      </Dialog>

      <RoleDescriptionDialog
        role={selectedRoleForDesc}
        onClose={() => setSelectedRoleForDesc(null)}
      />

      <StartGameBar
        label={t('common.start')}
        disabled={!enoughPlayers || tooManyRoles || tooManyWerewolves || packMatchesOthers}
        onClick={handleStart}
      />
    </>
  );
};
