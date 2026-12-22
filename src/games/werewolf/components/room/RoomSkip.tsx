/**
 * Host's way around a lost phone in a room game [ID: GAME-WEREWOLF-ROOM-SKIP]
 *
 * By day the host picks one of the players the room waits for; at night the current call is
 * skipped without naming a role or a player.
 */
import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import type { WerewolfRoomView } from '../../logic/werewolfRoomView';

interface Props {
  view: WerewolfRoomView;
  onSkip: (target?: string) => void;
}

interface Choice {
  target?: string;
  label: string;
  message: string;
}

export const RoomSkip: React.FC<Props> = ({ view, onSkip }) => {
  const { t } = useTranslation();
  const [pending, setPending] = useState<Choice | null>(null);

  const choices = (): Choice[] => {
    if (view.phase === 'NIGHT')
      return [
        {
          label: t('games.werewolf.room.skip_call'),
          message: t('games.werewolf.room.skip_call_confirm'),
        },
      ];
    if (view.phase === 'HUNTER_SHOT')
      return [
        {
          label: t('games.werewolf.room.skip_hunter'),
          message: t('games.werewolf.room.skip_hunter_confirm'),
        },
      ];
    return view.waiting.map((id) => {
      const name = view.players.find((p) => p.id === id)?.name ?? '';
      return {
        target: id,
        label: t('games.werewolf.room.skip_player', { name }),
        message: t('games.werewolf.room.skip_player_confirm', { name }),
      };
    });
  };
  const list = choices();
  if (list.length === 0) return null;

  return (
    <Box sx={{ mt: 4, textAlign: 'center' }}>
      <Typography variant="overline" color="text.secondary" display="block">
        {t('games.werewolf.room.skip_title')}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'center' }}>
        {list.map((choice) => (
          <Button
            key={choice.target ?? choice.label}
            variant="text"
            color="inherit"
            onClick={() => setPending(choice)}
            sx={{ minHeight: 48 }}
          >
            {choice.label}
          </Button>
        ))}
      </Box>
      <ConfirmDialog
        open={pending !== null}
        message={pending?.message ?? ''}
        confirmText={t('games.werewolf.room.skip_confirm')}
        confirmColor="warning"
        onConfirm={() => {
          onSkip(pending?.target);
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />
    </Box>
  );
};
