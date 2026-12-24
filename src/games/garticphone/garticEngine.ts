import type { GarticBook, GarticGameState, GarticPlayer, GarticStep, GarticTask } from './types';
import { ensureUniquePlayerName } from '../../lib/disambiguateName';
import { generateUUID } from '../../lib/uuid';

export const createInitialGarticState = (
  hostId: string,
  hostName: string,
  roomId = Math.random().toString(36).substring(2, 6).toUpperCase(),
  initialPlayers?: GarticPlayer[],
  gameId?: string,
): GarticGameState => {
  const players =
    initialPlayers && initialPlayers.length > 0
      ? initialPlayers
      : [
          {
            id: hostId,
            name: hostName,
            isHost: true,
            ready: true,
          },
        ];

  const totalRounds = players.length;
  const books: GarticBook[] = players.map((p) => ({
    ownerId: p.id,
    ownerName: p.name,
    steps: [],
  }));

  const assignments: Record<string, string> = {};
  players.forEach((p) => {
    assignments[p.id] = p.id;
  });

  return {
    id: gameId || generateUUID(),
    roomId,
    hostId,
    phase: 'prompt',
    roundIndex: 0,
    totalRounds,
    players,
    books,
    assignments,
    currentRevealBookIndex: 0,
    currentRevealStepIndex: 0,
  };
};

export const startGarticGame = (state: GarticGameState): GarticGameState => {
  if (state.players.length < 1) return state;

  const totalRounds = state.players.length;
  const books: GarticBook[] = state.players.map((p) => ({
    ownerId: p.id,
    ownerName: p.name,
    steps: [],
  }));

  const assignments: Record<string, string> = {};
  state.players.forEach((p) => {
    assignments[p.id] = p.id;
  });

  return {
    ...state,
    phase: 'prompt',
    roundIndex: 0,
    totalRounds,
    books,
    assignments,
    currentRevealBookIndex: 0,
    currentRevealStepIndex: 0,
  };
};

/** A player takes part in the running game if they own a book; everyone else waits. */
export const isPlayingGartic = (state: GarticGameState, playerId: string): boolean =>
  state.books.some((b) => b.ownerId === playerId);

/** The players of the running game. */
export const getGarticParticipants = (state: GarticGameState): GarticPlayer[] =>
  state.players.filter((p) => isPlayingGartic(state, p.id));

/**
 * Adds a player. Before the first step is submitted they are seated with their own book;
 * later they have none and wait for the next game (`startGarticGame`).
 */
export const addPlayerToGarticGame = (
  state: GarticGameState,
  player: GarticPlayer,
): GarticGameState => {
  if (state.players.some((p) => p.id === player.id)) {
    return state;
  }

  const uniqueName = ensureUniquePlayerName(player.name, state.players, player.id);
  const newPlayer: GarticPlayer = {
    ...player,
    name: uniqueName,
  };
  const players = [...state.players, newPlayer];

  const notStarted = state.phase === 'prompt' && state.books.every((b) => b.steps.length === 0);
  if (!notStarted) return { ...state, players };

  const books = [...state.books, { ownerId: newPlayer.id, ownerName: newPlayer.name, steps: [] }];
  return {
    ...state,
    players,
    books,
    assignments: { ...(state.assignments || {}), [newPlayer.id]: newPlayer.id },
    totalRounds: books.length,
  };
};

/**
 * Returns the target book assigned to a specific player in the current round.
 */
export const getPlayerAssignedBook = (
  state: GarticGameState,
  playerId: string,
): GarticBook | null => {
  if (!isPlayingGartic(state, playerId) || state.assignments?.[playerId] === '') return null;
  const assignedOwnerId = state.assignments?.[playerId] || playerId;
  return state.books.find((b) => b.ownerId === assignedOwnerId) ?? null;
};

/**
 * Checks if a specific player has submitted their step for the current round.
 * Robust check: checks if ANY step in ANY book has authorId === playerId and roundIndex === state.roundIndex.
 */
export const isPlayerFinishedCurrentRound = (state: GarticGameState, playerId: string): boolean => {
  return state.books.some((b) =>
    b.steps.some((s) => s.authorId === playerId && s.roundIndex === state.roundIndex),
  );
};

/**
 * What a player does in the running round, also after handing it in; null for who has no book in
 * it. `received` is the step they answer. `state.phase` does not tell: it is `drawing` in every
 * round after the first, and books may differ once a player sat a round out.
 */
export const getGarticRoundTask = (
  state: GarticGameState,
  playerId: string,
): { task: GarticTask; received: GarticStep | null } | null => {
  if (state.phase === 'lobby' || state.phase === 'reveal' || state.phase === 'finished')
    return null;
  const book = getPlayerAssignedBook(state, playerId);
  if (!book) return null;
  const answered = book.steps.length - (isPlayerFinishedCurrentRound(state, playerId) ? 1 : 0);
  const received = book.steps[answered - 1] ?? null;
  if (!received) return { task: 'prompt', received };
  return { task: received.type === 'prompt' ? 'drawing' : 'guessing', received };
};

/** The players the running round still waits for (not late joiners, not who sits it out). */
export const getGarticWaitingFor = (state: GarticGameState): GarticPlayer[] =>
  state.phase === 'lobby' || state.phase === 'reveal' || state.phase === 'finished'
    ? []
    : getGarticParticipants(state).filter(
        (p) => state.assignments?.[p.id] !== '' && !isPlayerFinishedCurrentRound(state, p.id),
      );

/**
 * Returns the assigned task for a specific player in the current round.
 */
export const getPlayerTaskForRound = (
  state: GarticGameState,
  playerId: string,
): {
  book: GarticBook | null;
  taskType: GarticTask | 'waiting';
  previousStep: GarticStep | null;
  hasSubmitted: boolean;
} => {
  if (state.phase === 'lobby' || state.phase === 'reveal' || state.phase === 'finished') {
    return { book: null, taskType: 'waiting', previousStep: null, hasSubmitted: false };
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    return { book: null, taskType: 'waiting', previousStep: null, hasSubmitted: false };
  }

  const hasSubmitted = isPlayerFinishedCurrentRound(state, playerId);
  const book = getPlayerAssignedBook(state, playerId);
  if (!book) {
    return { book: null, taskType: 'waiting', previousStep: null, hasSubmitted };
  }

  if (hasSubmitted) {
    return { book, taskType: 'waiting', previousStep: null, hasSubmitted: true };
  }

  const round = getGarticRoundTask(state, playerId);
  return {
    book,
    taskType: round?.task ?? 'waiting',
    previousStep: round?.received ?? null,
    hasSubmitted: false,
  };
};

/**
 * Submits a player's step and advances rounds/phase when all players have submitted.
 */
export const submitPlayerGarticStep = (
  state: GarticGameState,
  playerId: string,
  content: string,
): GarticGameState => {
  const { book, taskType, hasSubmitted } = getPlayerTaskForRound(state, playerId);
  if (!book || taskType === 'waiting' || hasSubmitted) return state;

  const player = state.players.find((p) => p.id === playerId);
  const stepType = taskType === 'drawing' ? 'drawing' : 'prompt';

  const newStep: GarticStep = {
    type: stepType,
    authorId: playerId,
    authorName: player?.name || 'Anonymous',
    content,
    timestamp: Date.now(),
    roundIndex: state.roundIndex,
  };

  const updatedBooks = state.books.map((b) =>
    b.ownerId === book.ownerId ? { ...b, steps: [...b.steps, newStep] } : b,
  );

  const tempState: GarticGameState = {
    ...state,
    books: updatedBooks,
  };

  // Check if all participants have completed their task for this round
  const participants = getGarticParticipants(tempState);
  const allCompleted = participants.every(
    (p) => state.assignments?.[p.id] === '' || isPlayerFinishedCurrentRound(tempState, p.id),
  );

  if (allCompleted) {
    const nextRoundIndex = state.roundIndex + 1;
    if (nextRoundIndex >= state.totalRounds) {
      // Game completed, go to Reveal phase!
      return {
        ...state,
        books: updatedBooks,
        phase: 'reveal',
        roundIndex: nextRoundIndex,
        currentRevealBookIndex: 0,
        currentRevealStepIndex: 0,
      };
    }

    // Rotate assignments among the participants
    const nextAssignments: Record<string, string> = {};
    const numPlayers = participants.length;
    const taken = new Set<string>();
    const wrote = (owner: string, pid: string) =>
      updatedBooks.find((b) => b.ownerId === owner)?.steps.some((s) => s.authorId === pid) ?? false;
    const preferred = participants.map((_p, idx) => {
      const prevPlayer = participants[(idx - 1 + numPlayers) % numPlayers];
      return state.assignments?.[prevPlayer.id] || prevPlayer.id;
    });
    // '' = no book left that this player has not written in: sits the round out.
    const pick = (pid: string, want: string): string => {
      if (!taken.has(want) && !wrote(want, pid)) return want;
      const alt = updatedBooks.find((b) => !taken.has(b.ownerId) && !wrote(b.ownerId, pid));
      return alt ? alt.ownerId : '';
    };
    participants.forEach((p, idx) => {
      const owner = pick(p.id, preferred[idx]);
      if (owner) taken.add(owner);
      nextAssignments[p.id] = owner;
    });

    return {
      ...state,
      books: updatedBooks,
      assignments: nextAssignments,
      roundIndex: nextRoundIndex,
      phase: 'drawing',
    };
  }

  return tempState;
};
