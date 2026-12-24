/**
 * What the end of a round on one device tells everybody [ID: GAME-IMPOSTER-ROUND-RESULT]
 *
 * The same shape as the result of a party room (`imposterRoomView`), so both show one component.
 */
import type { GameState } from './types';

export const roundResult = ({
  players,
  selectedWord,
  selectedHint,
  winner,
}: Pick<GameState, 'players' | 'selectedWord' | 'selectedHint' | 'winner'>) => ({
  imposterIds: players.filter((p) => p.isImposter).map((p) => p.id),
  word: selectedWord ?? '',
  hint: selectedHint ?? '',
  kicked: players.find((p) => p.isKicked)?.id ?? null,
  winner: winner ?? ('IMPOSTERS' as const),
});
