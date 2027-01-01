import { useTranslation } from 'react-i18next';
import { resolveVetoes } from '../logic/chips';
import { verdictOf } from '../logic/gaps';
import type { TimelineTurn } from '../logic/types';

/** Says after the solution who gets the song; null before it. */
export function useVerdictText(turn: TimelineTurn): string | null {
  const { t } = useTranslation();
  if (turn.phase !== 'revealed') return null;
  const verdict = verdictOf(turn);
  const isPlain = verdict === 'right' || !turn.chips;
  if (isPlain || (verdict === 'void' && !turn.vetoes.length)) {
    return t(`games.tunetrace.timeline.${verdict}`);
  }
  if (verdict === 'void') return t('games.tunetrace.chips.void');
  const winner = turn.players.find(({ id }) => id === resolveVetoes(turn));
  return winner
    ? t('games.tunetrace.chips.veto_won', { name: winner.name })
    : t('games.tunetrace.chips.discarded');
}
