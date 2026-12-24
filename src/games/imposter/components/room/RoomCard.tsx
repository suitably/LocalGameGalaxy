/**
 * The player's secret card in a party room: word, or "imposter" with the hint [ID: COMP-IMPOSTER-ROOM-CARD]
 *
 * Hidden until tapped so a neighbour cannot read it over the shoulder; after "understood" it can be
 * shown again any time during the round.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SecretRevealCard } from '../../../../components/games/SecretRevealCard';
import type { ImposterRoomView } from '../../logic/imposterRoom';
import { SecretWord } from '../SecretWord';

export const RoomCard: React.FC<{
  me: NonNullable<ImposterRoomView['me']>;
  onSeen?: () => void;
}> = ({ me, onSeen }) => {
  const { t } = useTranslation();
  return (
    <SecretRevealCard
      hiddenHint={t('games.imposter.room.card_hidden')}
      revealLabel={t('games.imposter.room.show_card')}
      hideLabel={t('games.imposter.room.hide_card')}
      confirmLabel={t('games.imposter.handover.understood')}
      onDone={me.seen ? undefined : onSeen}
      sx={{ mb: 3 }}
    >
      <SecretWord imposter={me.imposter} clue={me.clue} />
    </SecretRevealCard>
  );
};
