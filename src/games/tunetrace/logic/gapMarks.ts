import { pieceColorForSlot } from '../../../lib/themeTokens';
import { badgeOf } from './teams';
import type { TimelineTurn } from './types';

/** Whose chip or choice a gap is taken by. */
export interface GapMark {
  name: string;
  /** For the round picture. */
  badge: string;
  color: string;
  /** Takes the chip back; missing for the gap the player on turn chose. */
  onTakeBack?: () => void;
}

/** The gaps taken while the others can call a veto: the choice of the player on turn and chips. */
export function gapMarks(
  turn: TimelineTurn,
  takeBack: (gap: number) => void,
): ReadonlyMap<number, GapMark> | undefined {
  if (turn.phase !== 'vetoing') return undefined;
  const { players, playerId, gap, vetoes } = turn;
  const markOf = (wanted: string) => {
    const index = players.findIndex(({ id }) => id === wanted);
    const side = players[index];
    return { name: side.name, badge: badgeOf(side, index), color: pieceColorForSlot(index) };
  };
  return new Map<number, GapMark>([
    [gap, markOf(playerId)],
    ...vetoes.map((veto): [number, GapMark] => [
      veto.gap,
      { ...markOf(veto.playerId), onTakeBack: () => takeBack(veto.gap) },
    ]),
  ]);
}
