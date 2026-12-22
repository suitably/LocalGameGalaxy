/**
 * A player's own role card: hidden until tapped; pack, lover and seer findings below
 * [ID: GAME-WEREWOLF-ROOM-ROLE-CARD]
 */
import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { WerewolfRoomView } from '../../logic/werewolfRoomView';
import { RoleIcon } from '../RoleIcon';
import { SecretRevealCard } from '../../../../components/games/SecretRevealCard';

interface Props {
  view: WerewolfRoomView;
  me: NonNullable<WerewolfRoomView['me']>;
  /** Role reveal: confirms the card was read. */
  onSeen?: () => void;
}

export const RoomRoleCard: React.FC<Props> = ({ view, me, onSeen }) => {
  const { t } = useTranslation();
  const names = (ids: string[]) =>
    ids.map((id) => view.players.find((p) => p.id === id)?.name ?? '').join(', ');
  const role = (id: string) => t(`games.werewolf.roles.${id}`);

  return (
    <SecretRevealCard
      hiddenIcon={<RoleIcon icon="SECRET" fontSize={56} />}
      hiddenHint={t('games.werewolf.room.card_hidden')}
      revealLabel={t('games.werewolf.reveal_role')}
      hideLabel={t('games.werewolf.room.hide_role')}
      confirmLabel={t('games.werewolf.room.seen')}
      onDone={onSeen && !me.seen ? onSeen : undefined}
      sx={{ mb: 3 }}
    >
      <RoleIcon icon={me.role} fontSize={56} />
      <Typography variant="h5" color="secondary" gutterBottom>
        {role(me.role)}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t(`games.werewolf.role_descriptions.${me.role}`)}
      </Typography>
      {me.pack.length > 0 && (
        <Typography sx={{ mt: 1 }}>
          {t('games.werewolf.room.pack', { names: names(me.pack) })}
        </Typography>
      )}
      {me.lovers.length > 0 && (
        <Typography sx={{ mt: 1 }}>
          {t('games.werewolf.room.lovers', { names: names(me.lovers) })}
        </Typography>
      )}
      {me.insights.map((insight) => (
        <Typography key={`${insight.round}-${insight.targetId}`} sx={{ mt: 1 }}>
          {t('games.werewolf.room.insight', {
            name: names([insight.targetId]),
            role: role(insight.role),
          })}
        </Typography>
      ))}
    </SecretRevealCard>
  );
};
