import React, { useState, useMemo, useEffect } from 'react';
import { Box, Typography, Button, IconButton } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoRounded';
import VolumeUpIcon from '@mui/icons-material/VolumeUpRounded';
import VolumeOffIcon from '@mui/icons-material/VolumeOffRounded';
import { useTranslation } from 'react-i18next';
import type { Player, NightAction, Role, RoleDefinition } from '../logic/types';
import { getNextNightRole, getNightRolesToAct } from '../logic/nightRoles';
import { useTTS } from '../hooks/useTTS';
import { CustomRoleNight } from './night/CustomRoleNight';
import { StandardRoleNight } from './night/StandardRoleNight';
import { RoleInfoDialog } from './night/RoleInfoDialog';
import { RoleIcon } from './RoleIcon';

interface NightPhaseProps {
  players: Player[];
  customRoles: RoleDefinition[];
  round: number;
  nightActionLog: string[];
  onNextPhase: () => void;
  onNightAction: (action: NightAction, role: Role) => void;
}

export const NightPhase: React.FC<NightPhaseProps> = ({
  players,
  customRoles = [],
  round,
  nightActionLog,
  onNextPhase,
  onNightAction,
}) => {
  const { t } = useTranslation();
  const { speak, enabled: ttsEnabled, setEnabled: setTtsEnabled } = useTTS();
  // The role called last; its turn lasts until it is done, even if its action takes it off the list
  const [turn, setTurn] = useState<{ role: Role | null; done: boolean }>({
    role: null,
    done: true,
  });
  const [isMorningComing, setIsMorningComing] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);

  const rolesToAct = useMemo(
    () => getNightRolesToAct(players, customRoles, round, nightActionLog),
    [players, customRoles, round, nightActionLog],
  );
  const activeRole = turn.done
    ? getNextNightRole(rolesToAct, customRoles, turn.role)
    : (turn.role ?? undefined);
  const activeCustomRole = customRoles.find((cr) => cr.id === activeRole);

  if (turn.done && activeRole) setTurn({ role: activeRole, done: false });

  const nextRole = () => setTurn((prev) => ({ ...prev, done: true }));

  // Automatically trigger morning when all roles have acted
  if (!isMorningComing && turn.role && !activeRole) {
    setIsMorningComing(true);
  }

  // Handle phase transition timer whenever morning starts
  useEffect(() => {
    if (isMorningComing) {
      const timer = setTimeout(onNextPhase, 2000);
      return () => clearTimeout(timer);
    }
  }, [isMorningComing, onNextPhase]);

  const getDescription = () => {
    if (!activeRole) return '';
    return activeCustomRole
      ? activeCustomRole.description
      : t(`games.werewolf.role_descriptions.${activeRole}`);
  };

  const getRoleName = () => {
    if (!activeRole) return '';
    return activeCustomRole ? activeCustomRole.name : t(`games.werewolf.roles.${activeRole}`);
  };

  // Narrate active role instructions when turn transitions
  useEffect(() => {
    if (isMorningComing) {
      speak(t('games.werewolf.narrator.morning_coming'));
      return;
    }
    if (activeRole) {
      speak(activeCustomRole?.narratorText || `${getRoleName()}. ${getDescription()}`);
    }
  }, [activeRole, isMorningComing, speak, t]);

  if (isMorningComing) {
    return (
      <Box sx={{ textAlign: 'center', mt: 10 }}>
        <Typography variant="h5">{t('games.werewolf.narrator.morning_coming')}</Typography>
        <Box sx={{ mt: 2, fontSize: '4rem' }}>
          <RoleIcon icon="MORNING" fontSize="inherit" />
        </Box>
      </Box>
    );
  }

  if (!activeRole) {
    return (
      <Box textAlign="center" mt={10}>
        <Button variant="contained" onClick={() => setIsMorningComing(true)}>
          {t('games.werewolf.narrator.skip_to_morning')}
        </Button>
      </Box>
    );
  }

  // A custom definition (also an override of a built-in role) uses the generic ability flow.
  const content = activeCustomRole ? (
    <CustomRoleNight
      key={activeRole}
      role={activeCustomRole}
      players={players}
      round={round}
      onNightAction={onNightAction}
      onNext={nextRole}
    />
  ) : (
    <StandardRoleNight
      role={activeRole}
      players={players}
      customRoles={customRoles}
      round={round}
      nightActionLog={nightActionLog}
      onAction={(action) => {
        onNightAction(action, activeRole);
        nextRole();
      }}
      onSkip={nextRole}
    />
  );

  return (
    <Box sx={{ position: 'relative' }}>
      <Box sx={{ position: 'absolute', top: -48, right: 0, zIndex: 10, display: 'flex', gap: 1 }}>
        <IconButton
          onClick={() => setTtsEnabled(!ttsEnabled)}
          color={ttsEnabled ? 'primary' : 'default'}
          size="small"
          aria-label={t('games.werewolf.ui.toggle_narrator')}
        >
          {ttsEnabled ? <VolumeUpIcon /> : <VolumeOffIcon />}
        </IconButton>
        <IconButton
          onClick={() => setIsInfoOpen(true)}
          color="info"
          size="small"
          aria-label={t('games.werewolf.ui.role_info')}
        >
          <InfoIcon />
        </IconButton>
      </Box>

      {content}

      <RoleInfoDialog
        open={isInfoOpen}
        title={getRoleName()}
        description={getDescription()}
        onClose={() => setIsInfoOpen(false)}
      />
    </Box>
  );
};
