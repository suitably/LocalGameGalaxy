import type {
  DartsResult,
  DartThrow,
  GameMode,
  GameSettings,
  PersistedState,
  Player,
  Turn,
} from './dartsTypes';

export const COUNT_UP_ROUNDS = 8;

export type DartsState = PersistedState;

export type DartsAction =
  | { type: 'addThrow'; throwData: DartThrow }
  | { type: 'undo' }
  | { type: 'reset' }
  | { type: 'updateSettings'; settings: Partial<GameSettings> }
  | { type: 'updatePlayers'; players: Player[] };

export function calculateStartingScore(mode: GameMode): number {
  if (mode === '301') return 301;
  if (mode === '501') return 501;
  return 0; // count_up
}

export function calculatePlayerScore(
  mode: GameMode,
  turns: Turn[],
  currentTurnThrows: DartThrow[],
  currentPlayerId: string | null,
  targetPlayerId: string,
): number {
  const isCountDown = mode === '301' || mode === '501';
  let score = isCountDown ? calculateStartingScore(mode) : 0;

  for (const turn of turns) {
    if (turn.playerId === targetPlayerId) {
      if (isCountDown) {
        if (!turn.busted) score -= turn.throws.reduce((acc, t) => acc + t.score, 0);
      } else {
        score += turn.throws.reduce((acc, t) => acc + t.score, 0);
      }
    }
  }

  // Apply current turn throws
  if (targetPlayerId === currentPlayerId) {
    if (isCountDown) {
      score -= currentTurnThrows.reduce((acc, t) => acc + t.score, 0);
    } else {
      score += currentTurnThrows.reduce((acc, t) => acc + t.score, 0);
    }
  }

  return score;
}

export function evaluateThrow(
  currentScore: number,
  throwData: DartThrow,
  settings: GameSettings,
): { newScore: number; isBusted: boolean; isWinner: boolean } {
  const isCountDown = settings.mode === '301' || settings.mode === '501';
  const newScore = isCountDown ? currentScore - throwData.score : currentScore + throwData.score;

  let isBusted = false;
  let isWinner = false;

  if (isCountDown) {
    if (newScore < 0 || (newScore === 1 && settings.doubleOut)) {
      isBusted = true;
    } else if (newScore === 0) {
      if (settings.doubleOut && throwData.multiplier !== 2 && throwData.value !== 50) {
        isBusted = true;
      } else {
        isWinner = true;
      }
    }
  }

  return { newScore, isBusted, isWinner };
}

/** The running count-up round, 1 to COUNT_UP_ROUNDS; a round is one turn per player. */
export function countUpRound(state: DartsState): number {
  return Math.min(Math.floor(state.turns.length / state.players.length) + 1, COUNT_UP_ROUNDS);
}

/**
 * Count-up ends after COUNT_UP_ROUNDS, but only on a full round: games saved before the limit
 * existed can be longer and stop mid-round, and they first finish that round.
 */
function countUpOver({ players, turns, currentTurnThrows }: DartsState): boolean {
  const fullRound = turns.length % players.length === 0 && currentTurnThrows.length === 0;
  return fullRound && turns.length >= COUNT_UP_ROUNDS * players.length;
}

/** Derived from the turns, so saved games need no extra field and undo reopens a game. */
export function getDartsResult(state: DartsState): DartsResult {
  const { settings, players, turns, winner } = state;
  if (winner) return { status: 'won', winnerId: winner };
  if (settings.mode !== 'count_up' || !countUpOver(state)) {
    return { status: 'running' };
  }
  const totals = players.map((p) => calculatePlayerScore(settings.mode, turns, [], null, p.id));
  const best = Math.max(...totals);
  const leaders = players.filter((_, i) => totals[i] === best).map((p) => p.id);
  return leaders.length === 1
    ? { status: 'won', winnerId: leaders[0] }
    : { status: 'draw', playerIds: leaders };
}

/** `names` are the players of a new game; the caller localizes them. */
export function createInitialState(saved: PersistedState | null, names: string[]): DartsState {
  return (
    saved ?? {
      settings: { mode: '501', doubleOut: true },
      players: names.map((name, i) => ({ id: String(i + 1), name })),
      turns: [],
      currentPlayerIndex: 0,
      currentTurnThrows: [],
      winner: null,
    }
  );
}

function resetProgress(state: DartsState): DartsState {
  return { ...state, turns: [], currentPlayerIndex: 0, currentTurnThrows: [], winner: null };
}

function addThrow(state: DartsState, throwData: DartThrow): DartsState {
  if (getDartsResult(state).status !== 'running') return state;
  const { players, currentPlayerIndex, settings, currentTurnThrows, turns } = state;
  const currentPlayer = players[currentPlayerIndex];
  const isCountDown = settings.mode === '301' || settings.mode === '501';
  const currentScore = calculatePlayerScore(
    settings.mode,
    turns,
    currentTurnThrows,
    currentPlayer?.id ?? null,
    currentPlayer.id,
  );
  const { newScore, isBusted, isWinner } = evaluateThrow(currentScore, throwData, settings);
  const updatedThrows = [...currentTurnThrows, throwData];

  if (!(isBusted || isWinner || updatedThrows.length === 3)) {
    return { ...state, currentTurnThrows: updatedThrows };
  }

  const turnTotal = currentTurnThrows.reduce((a, b) => a + b.score, 0);
  const scoreBeforeTurn = isCountDown ? currentScore + turnTotal : currentScore - turnTotal;
  const newTurn: Turn = {
    playerId: currentPlayer.id,
    throws: updatedThrows,
    scoreBefore: scoreBeforeTurn,
    scoreAfter: isBusted ? scoreBeforeTurn : newScore,
    busted: isBusted,
  };
  return {
    ...state,
    turns: [...turns, newTurn],
    currentTurnThrows: [],
    winner: isWinner ? currentPlayer.id : state.winner,
    currentPlayerIndex: isWinner ? currentPlayerIndex : (currentPlayerIndex + 1) % players.length,
  };
}

function undo(state: DartsState): DartsState {
  const next = state.winner ? { ...state, winner: null } : state;
  if (next.currentTurnThrows.length > 0) {
    return { ...next, currentTurnThrows: next.currentTurnThrows.slice(0, -1) };
  }
  if (next.turns.length === 0) return next;
  const lastTurn = next.turns[next.turns.length - 1];
  return {
    ...next,
    turns: next.turns.slice(0, -1),
    currentPlayerIndex: next.players.findIndex((p) => p.id === lastTurn.playerId),
    currentTurnThrows:
      lastTurn.throws.length > 0 ? lastTurn.throws.slice(0, -1) : next.currentTurnThrows,
  };
}

export function dartsReducer(state: DartsState, action: DartsAction): DartsState {
  switch (action.type) {
    case 'addThrow':
      return addThrow(state, action.throwData);
    case 'undo':
      return undo(state);
    case 'reset':
      return resetProgress(state);
    case 'updateSettings': {
      const changedMode =
        action.settings.mode !== undefined && action.settings.mode !== state.settings.mode;
      const base = changedMode ? resetProgress(state) : state;
      return { ...base, settings: { ...state.settings, ...action.settings } };
    }
    case 'updatePlayers': {
      const changed =
        state.players.length !== action.players.length ||
        state.players.some((p, i) => p.id !== action.players[i].id);
      return { ...(changed ? resetProgress(state) : state), players: action.players };
    }
  }
}
