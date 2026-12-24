/**
 * Rules of Whisperword (Flüsterwort): roles, word options and the round's phases [ID: GAME-WHISPERWORD-LOGIC]
 *
 * One archivist knows the secret word and answers yes/no questions. The readers try to find the
 * word; a hidden forger knows it and steers them away, a hidden confidant knows it and helps.
 */
import type {
  AnswerCounts,
  Team,
  WhisperwordAction,
  WhisperwordPlayer,
  WhisperwordState,
} from './types';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 12;
/** Answers the archivist may give before the round is lost. */
export const ANSWER_BUDGET = 30;
const WORD_OPTION_COUNT = 3;
/** From this many players a second forger may join. */
const TWO_FORGERS_FROM = 7;

export function maxForgers(playerCount: number): number {
  return playerCount >= TWO_FORGERS_FROM ? 2 : 1;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Deals one archivist, one confidant, the forgers and readers; the lobby order is kept. */
export function assignRoles(
  names: readonly string[],
  forgerCount: number,
  random: () => number = Math.random,
): WhisperwordPlayer[] {
  const forgers = Math.min(Math.max(1, forgerCount), maxForgers(names.length));
  const order = shuffled(
    names.map((_, i) => i),
    random,
  );
  const archivist = order[0];
  const confidant = order[1];
  const forgerSeats = new Set(order.slice(2, 2 + forgers));
  return names.map((name, i) => ({
    id: `p${i}`,
    name,
    role:
      i === archivist
        ? 'archivist'
        : i === confidant
          ? 'confidant'
          : forgerSeats.has(i)
            ? 'forger'
            : 'reader',
  }));
}

/** The words the archivist chooses from. */
export function drawWordOptions(
  words: readonly string[],
  random: () => number = Math.random,
): string[] {
  return shuffled(words, random).slice(0, WORD_OPTION_COUNT);
}

/** Everyone who gets the device in the reveal phase: all but the archivist. */
export function revealOrder(players: readonly WhisperwordPlayer[]): WhisperwordPlayer[] {
  return players.filter((p) => p.role !== 'archivist');
}

export function answersGiven(answers: AnswerCounts): number {
  return answers.yes + answers.no + answers.maybe;
}

/**
 * Who can be named at the end. Solved: the forgers show themselves and pick the confidant among
 * the others. Not solved: the table picks a forger among everyone but the archivist.
 */
export function accuseCandidates(
  players: readonly WhisperwordPlayer[],
  solved: boolean,
): WhisperwordPlayer[] {
  return players.filter((p) => p.role !== 'archivist' && !(solved && p.role === 'forger'));
}

function winnerOf(solved: boolean, accused: WhisperwordPlayer): Team {
  if (solved) return accused.role === 'confidant' ? 'forgers' : 'readers';
  return accused.role === 'forger' ? 'readers' : 'forgers';
}

export const INITIAL_STATE: WhisperwordState = { phase: 'lobby' };

export function whisperwordReducer(
  state: WhisperwordState,
  action: WhisperwordAction,
): WhisperwordState {
  if (action.type === 'reset') return INITIAL_STATE;
  if (action.type === 'start') {
    if (action.players.length < MIN_PLAYERS || action.options.length === 0) return state;
    const { players, settings, options } = action;
    return { phase: 'pick', players, settings, options };
  }
  const round =
    state.phase === 'lobby' ? null : { players: state.players, settings: state.settings };
  if (!round) return state;

  switch (action.type) {
    case 'pickWord':
      if (state.phase !== 'pick' || !state.options.includes(action.word)) return state;
      return { ...round, phase: 'reveal', word: action.word, index: 0 };
    case 'nextReveal': {
      if (state.phase !== 'reveal') return state;
      const { word, index } = state;
      if (index + 1 < revealOrder(state.players).length) return { ...state, index: index + 1 };
      return {
        ...round,
        phase: 'questions',
        word,
        answers: { yes: 0, no: 0, maybe: 0 },
        clock: { left: state.settings.timerSeconds, paused: false },
      };
    }
    case 'answer': {
      if (state.phase !== 'questions') return state;
      const answers = { ...state.answers, [action.answer]: state.answers[action.answer] + 1 };
      if (answersGiven(answers) >= ANSWER_BUDGET) {
        return { ...round, phase: 'accuse', word: state.word, end: 'answers' };
      }
      return { ...state, answers };
    }
    case 'clock':
      return state.phase === 'questions' ? { ...state, clock: action.clock } : state;
    case 'solved':
    case 'timeUp':
      if (state.phase !== 'questions') return state;
      return {
        ...round,
        phase: 'accuse',
        word: state.word,
        end: action.type === 'solved' ? 'solved' : 'time',
      };
    case 'accuse': {
      if (state.phase !== 'accuse') return state;
      const solved = state.end === 'solved';
      const accused = accuseCandidates(state.players, solved).find((p) => p.id === action.playerId);
      if (!accused) return state;
      const { word, end } = state;
      return {
        ...round,
        phase: 'result',
        word,
        end,
        accusedId: accused.id,
        winner: winnerOf(solved, accused),
      };
    }
    default:
      return state;
  }
}
