/**
 * The shared reveal card with Whisperword's "pass to" texts [ID: GAME-WHISPERWORD-SECRET-CARD]
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SecretRevealCard } from '../../../components/games/SecretRevealCard';

interface SecretCardProps {
  playerName: string;
  /** Shown under the name while the card is still closed. */
  hint?: string;
  /** Confirm button under the secret; omit when the content confirms itself. */
  onDone?: () => void;
  confirmLabel?: string;
  children: React.ReactNode;
}

export const SecretCard: React.FC<SecretCardProps> = ({ playerName, hint, ...card }) => {
  const { t } = useTranslation();
  return (
    <SecretRevealCard
      title={t('games.whisperword.pass_to', { name: playerName })}
      hiddenHint={hint}
      revealLabel={t('games.whisperword.show')}
      {...card}
    />
  );
};
