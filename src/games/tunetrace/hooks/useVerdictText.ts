import { useTranslation } from 'react-i18next';
import { resolveVetoes } from '../logic/chips';
import { positionOf, verdictOf } from '../logic/gaps';
import { tableAfter } from '../logic/timeline';
import type { TimelineTurn } from '../logic/types';

/** Says after the solution who gets the song, or how many shared lives are left; null before it. */
export function useVerdictText(turn: TimelineTurn): string | null {
  const { t } = useTranslation();
  if (turn.phase !== 'revealed') return null;
  const verdict = verdictOf(turn);
  const position = positionOf(turn);
  if (position !== null && position !== turn.gap) return t('games.tunetrace.timeline.right_decade');
  const after = tableAfter(turn);
  const isLate = turn.gap === 'late';
  const wrong = isLate ? 'late' : 'wrong';
  if (after.mode === 'together' && verdict === 'wrong') {
    return after.lives
      ? t(`games.tunetrace.together.${wrong}`, { count: after.lives })
      : t(`games.tunetrace.together.${wrong}_last`);
  }
  const isPlain = verdict === 'right' || turn.mode === 'together' || !turn.chips;
  if (isPlain || (verdict === 'void' && !turn.vetoes.length)) {
    return t(`games.tunetrace.timeline.${isLate ? 'late' : verdict}`);
  }
  if (verdict === 'void') return t('games.tunetrace.chips.void');
  const winner = turn.players.find(({ id }) => id === resolveVetoes(turn));
  return winner
    ? t('games.tunetrace.chips.veto_won', { name: winner.name })
    : t(`games.tunetrace.chips.${isLate ? 'late' : 'discarded'}`);
}
