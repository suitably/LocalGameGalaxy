/**
 * The game with timelines: songs are put between the years that are already there, by every player
 * or team on a timeline of their own or by all together on one
 * [ID: GAME-TUNETRACE-TIMELINE-LOGIC]
 */
import { nextPlayerId } from '../../../modules/pass-and-play';
import { chipsAfter, dealChips, resolveVetoes, withTaken } from './chips';
import { insertAt, insertByYear, isDated, positionOf, verdictOf } from './gaps';
import { drawFromPlaylist, songsOf, type Pick } from './round';
import type {
  DatedSong,
  Deck,
  PlacingTurn,
  RevealedTurn,
  TimelineGame,
  TimelinePlayer,
  TimelineRules,
  TimelineSide,
  TimelineTable,
  Versus,
  VetoingTurn,
} from './types';

export const TARGETS = [5, 7, 10, 15] as const;
export const DEFAULT_TARGET = 10;
export const MAX_TIMELINE_PLAYERS = 8;
/** Wrong gaps that end a game together; a starting value (#2564). */
export const LIVES = 3;

const datedDeck = (deck: Deck): Deck => ({
  ...deck,
  cards: Object.fromEntries(Object.entries(deck.cards).filter(([, song]) => isDated(song))),
});

/** How many songs of the playlist can stand on a timeline and are not in `played`. */
export const countFresh = (deck: Deck, played: readonly string[] = []): number =>
  songsOf(datedDeck(deck)).filter(({ youtubeId }) => !played.includes(youtubeId)).length;

/**
 * So many songs a game needs: without a wrong guess, everybody reaches the target; together, the
 * first song and one turn for everybody.
 */
export const songsNeeded = (players: number, rules: TimelineRules): number =>
  rules.mode === 'versus' ? players * rules.target : players + 1;

/** A song nobody had yet; unlike a playlist round, the game never starts the playlist over. */
function draw(deck: Deck, played: readonly string[], pick: Pick) {
  if (!countFresh(deck, played)) return null;
  const round = drawFromPlaylist(datedDeck(deck), played, pick);
  return round && { song: round.song, played: round.played };
}

/** First songs for `count` timelines, and the songs drawn for them. */
function deal(deck: Deck, count: number, pick: Pick) {
  let played: readonly string[] = [];
  const firsts = Array.from({ length: count }, (): DatedSong[] => {
    const first = draw(deck, played, pick);
    played = first?.played ?? played;
    return first && isDated(first.song) ? [first.song] : [];
  });
  return { firsts, played };
}

/** Every timeline gets a first song, then the first player's turn begins; null with too few songs. */
export function startTimelineGame(
  deck: Deck,
  players: readonly TimelineSide[],
  rules: TimelineRules,
  pick: Pick,
): PlacingTurn | null {
  if (!players.length || countFresh(deck) < songsNeeded(players.length, rules)) return null;
  const { firsts, played } = deal(deck, rules.mode === 'versus' ? players.length : 1, pick);
  const turn = draw(deck, played, pick);
  if (!turn) return null;
  const begin = { phase: 'placing', round: 1, playerId: players[0].id, ...turn } as const;
  if (rules.mode === 'together')
    return { ...begin, mode: rules.mode, players: [...players], songs: firsts[0], lives: LIVES };
  const { mode, target, startChips } = rules;
  return {
    ...begin,
    mode,
    target,
    players: players.map((player, i) => ({ ...player, songs: firsts[i] })),
    chips: startChips === null ? null : dealChips(players, startChips),
  };
}

/** The choice of the player on turn; with chips the others can object before the solution. */
export const placeSong = (turn: PlacingTurn, gap: number): VetoingTurn | RevealedTurn => {
  if (turn.mode === 'versus' && turn.chips && turn.players.length > 1)
    return { ...turn, chips: turn.chips, phase: 'vetoing', gap, vetoes: [] };
  return { ...turn, phase: 'revealed', gap, vetoes: [], taken: [] };
};

/** Shows the solution; without a chosen gap the song does not count. */
export const showSolution = (turn: PlacingTurn | VetoingTurn): RevealedTurn => ({
  ...turn,
  phase: 'revealed',
  gap: turn.phase === 'vetoing' ? turn.gap : null,
  vetoes: turn.phase === 'vetoing' ? turn.vetoes : [],
  taken: [],
});

/** The time ran out before a choice: a wrong place, and without a gap nobody can object to it. */
export const placeLate = (turn: PlacingTurn): RevealedTurn => ({
  ...turn,
  phase: 'revealed',
  gap: 'late',
  vetoes: [],
  taken: [],
});

/** The players with the song of this turn on the timeline of whoever placed it right. */
export function playersAfter(turn: Versus<RevealedTurn>): TimelinePlayer[] {
  const { song, playerId } = turn;
  const winner = resolveVetoes(turn);
  const players = withTaken(turn);
  if (winner === null || !isDated(song)) return players;
  // Without other songs taken, the song stays in the very gap the player chose.
  const position = winner === playerId && !turn.taken.length ? positionOf(turn) : null;
  return players.map((player) => {
    if (player.id !== winner) return player;
    const songs =
      position === null ? insertByYear(player.songs, song) : insertAt(player.songs, song, position);
    return { ...player, songs };
  });
}

/** The table after this turn: a right song is on a timeline, a wrong one costs a shared life. */
export function tableAfter(turn: RevealedTurn): TimelineTable {
  const { song, round, played } = turn;
  if (turn.mode === 'versus') {
    const { mode, target } = turn;
    return { mode, target, players: playersAfter(turn), chips: chipsAfter(turn), round, played };
  }
  const { mode, players, songs, lives } = turn;
  const position = positionOf(turn);
  return {
    mode,
    players,
    songs: position !== null && isDated(song) ? insertAt(songs, song, position) : songs,
    lives: verdictOf(turn) === 'wrong' ? lives - 1 : lives,
    round,
    played,
  };
}

export const isTargetReached = ({
  players,
  target,
}: {
  players: readonly TimelinePlayer[];
  target: number;
}): boolean => players.some(({ songs }) => songs.length >= target);

/**
 * Who gets the next song; null when the game is over. Each for themselves, everybody finishes the
 * round in which the target was reached, and no round begins for which the playlist is too short.
 * Together, the last life or the last song ends the game at once.
 */
export function upNext(turn: RevealedTurn, deck: Deck): string | null {
  const { playerId, played } = turn;
  const fresh = countFresh(deck, played);
  if (verdictOf(turn) === 'void') return fresh ? playerId : null;
  const table = tableAfter(turn);
  const next = nextPlayerId(table.players, playerId);
  if (table.mode === 'together') return table.lives > 0 && fresh ? next : null;
  if (next !== table.players[0].id) return fresh ? next : null;
  return isTargetReached(table) || fresh < table.players.length ? null : next;
}

export function nextTurn(turn: RevealedTurn, deck: Deck, pick: Pick): TimelineGame {
  const table = tableAfter(turn);
  const playerId = upNext(turn, deck);
  const drawn = playerId === null ? null : draw(deck, table.played, pick);
  if (playerId === null || !drawn) return { ...table, phase: 'finished' };
  const isNewRound = verdictOf(turn) !== 'void' && playerId === table.players[0].id;
  const round = isNewRound ? table.round + 1 : table.round;
  return { ...table, phase: 'placing', round, playerId, ...drawn };
}

/**
 * Whether the player on turn can choose to have another song: against each other, only while the
 * deck still has one for everybody whose turn comes in this round.
 */
export function canSkip(turn: PlacingTurn, deck: Deck): boolean {
  const players: readonly { id: string }[] = turn.players;
  const turnsLeft = players.length - players.findIndex(({ id }) => id === turn.playerId);
  return countFresh(deck, turn.played) >= (turn.mode === 'versus' ? turnsLeft : 1);
}

/** Another song for the same player; this one is out for the rest of the game, chips on gaps go back. */
export const skipSong = (turn: PlacingTurn | VetoingTurn, deck: Deck, pick: Pick): TimelineGame =>
  nextTurn({ ...showSolution(turn), gap: null }, deck, pick);

/** Whoever has the most songs; several with a tie. */
export function winners(players: readonly TimelinePlayer[]): TimelinePlayer[] {
  const most = Math.max(...players.map(({ songs }) => songs.length));
  return players.filter(({ songs }) => songs.length === most);
}
