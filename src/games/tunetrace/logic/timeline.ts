/**
 * The game with timelines: songs are put between the years that are already there, by every player
 * or team on a timeline of their own or by all together on one
 * [ID: GAME-TUNETRACE-TIMELINE-LOGIC]
 */
import { nextPlayerId } from '../../../modules/pass-and-play';
import { drawFromPlaylist, songsOf, type Pick } from './round';
import type {
  DatedSong,
  Deck,
  GapChoice,
  PlacingTurn,
  RevealedTurn,
  Song,
  TimelineGame,
  TimelinePlayer,
  TimelineRules,
  TimelineSide,
  TimelineTable,
} from './types';

export const TARGETS = [5, 7, 10, 15] as const;
export const DEFAULT_TARGET = 10;
export const MAX_TIMELINE_PLAYERS = 8;
/** Wrong gaps that end a game together; a starting value (#2564). */
export const LIVES = 3;

/** `void`: the song does not count, because nobody chose a gap or it has no year any more. */
export type Verdict = 'right' | 'wrong' | 'void';

const isDated = (song: Song): song is DatedSong => song.year !== undefined;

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
  return rules.mode === 'versus'
    ? { ...begin, ...rules, players: players.map((p, i) => ({ ...p, songs: firsts[i] })) }
    : { ...begin, ...rules, players: [...players], songs: firsts[0], lives: LIVES };
}

/** `gap` is the number of songs left of it. The year of a neighbour is right on both its sides. */
export function isRightGap(timeline: readonly DatedSong[], gap: number, year: string): boolean {
  const wanted = Number(year);
  return (
    timeline.slice(0, gap).every((song) => Number(song.year) <= wanted) &&
    timeline.slice(gap).every((song) => wanted <= Number(song.year))
  );
}

/** The timeline on which the song of this turn belongs. */
export const timelineOf = (table: TimelineTable, playerId: string): readonly DatedSong[] =>
  table.mode === 'together'
    ? table.songs
    : (table.players.find(({ id }) => id === playerId)?.songs ?? []);

/** Shows the solution; `gap` is null when the player asks for it without having chosen. */
export const placeSong = (turn: PlacingTurn, gap: GapChoice | null): RevealedTurn => ({
  ...turn,
  phase: 'revealed',
  gap,
});

/** Read from the song every time, so a year corrected after the solution counts. */
export function verdictOf(turn: RevealedTurn): Verdict {
  const { song, gap } = turn;
  // Out of time is a wrong place, whatever the year turns out to be.
  if (gap === 'late') return 'wrong';
  if (gap === null || !isDated(song)) return 'void';
  return isRightGap(timelineOf(turn, turn.playerId), gap, song.year) ? 'right' : 'wrong';
}

/** The table after this turn: a right song is on the timeline, a wrong one costs a shared life. */
export function tableAfter(turn: RevealedTurn): TimelineTable {
  const { song, gap, round, played } = turn;
  const verdict = verdictOf(turn);
  const withSong = (songs: readonly DatedSong[]) =>
    verdict === 'right' && typeof gap === 'number' && isDated(song)
      ? [...songs.slice(0, gap), song, ...songs.slice(gap)]
      : songs;
  if (turn.mode === 'together') {
    const { mode, players, songs, lives } = turn;
    const left = verdict === 'wrong' ? lives - 1 : lives;
    return { mode, players, songs: withSong(songs), lives: left, round, played };
  }
  const { mode, target, playerId } = turn;
  const players = turn.players.map((player) =>
    player.id === playerId ? { ...player, songs: withSong(player.songs) } : player,
  );
  return { mode, target, players, round, played };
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

/** Another song for the same player, for a video that does not play. */
export const skipSong = (turn: PlacingTurn, deck: Deck, pick: Pick): TimelineGame =>
  nextTurn(placeSong(turn, null), deck, pick);

/** Whoever has the most songs; several with a tie. */
export function winners(players: readonly TimelinePlayer[]): TimelinePlayer[] {
  const most = Math.max(...players.map(({ songs }) => songs.length));
  return players.filter(({ songs }) => songs.length === most);
}
