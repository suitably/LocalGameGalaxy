/**
 * The game with timelines: every player puts songs between the years they already have
 * [ID: GAME-TUNETRACE-TIMELINE-LOGIC]
 */
import { nextPlayerId } from '../../../modules/pass-and-play';
import { drawFromPlaylist, songsOf, type Pick } from './round';
import type {
  DatedSong,
  Deck,
  PlacingTurn,
  RevealedTurn,
  Song,
  TimelineGame,
  TimelinePlayer,
} from './types';

export const TARGETS = [5, 7, 10, 15] as const;
export const DEFAULT_TARGET = 10;
export const MAX_TIMELINE_PLAYERS = 8;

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

/** Without a wrong guess, so many songs are drawn until everybody has reached the target. */
export const songsNeeded = (players: number, target: number): number => players * target;

/** A song nobody had yet; unlike a playlist round, the game never starts the playlist over. */
function draw(deck: Deck, played: readonly string[], pick: Pick) {
  if (!countFresh(deck, played)) return null;
  const round = drawFromPlaylist(datedDeck(deck), played, pick);
  return round && { song: round.song, played: round.played };
}

/** Everybody gets a first song, then the first player's turn begins; null with too few songs. */
export function startTimelineGame(
  deck: Deck,
  players: readonly Omit<TimelinePlayer, 'songs'>[],
  target: number,
  pick: Pick,
): PlacingTurn | null {
  if (!players.length || countFresh(deck) < songsNeeded(players.length, target)) return null;
  let played: readonly string[] = [];
  const dealt = players.map((player): TimelinePlayer => {
    const first = draw(deck, played, pick);
    played = first?.played ?? played;
    return { ...player, songs: first && isDated(first.song) ? [first.song] : [] };
  });
  const turn = draw(deck, played, pick);
  return (
    turn && { phase: 'placing', target, players: dealt, round: 1, playerId: dealt[0].id, ...turn }
  );
}

/** `gap` is the number of songs left of it. The year of a neighbour is right on both its sides. */
export function isRightGap(timeline: readonly DatedSong[], gap: number, year: string): boolean {
  const wanted = Number(year);
  return (
    timeline.slice(0, gap).every((song) => Number(song.year) <= wanted) &&
    timeline.slice(gap).every((song) => wanted <= Number(song.year))
  );
}

const decadeOf = (year: string) => Math.floor(Number(year) / 10);

/** Whether a song next to the gap is from the same decade, like 1980 to 1989. */
const isSameDecade = (timeline: readonly DatedSong[], gap: number, year: string): boolean =>
  [timeline[gap - 1], timeline[gap]].some(
    (neighbour) => neighbour && decadeOf(neighbour.year) === decadeOf(year),
  );

export const playerOfTurn = ({ players, playerId }: PlacingTurn | RevealedTurn) =>
  players.find(({ id }) => id === playerId);

export const songsOfTurn = (turn: PlacingTurn | RevealedTurn) => playerOfTurn(turn)?.songs ?? [];

/** Shows the solution; `gap` is null when the player sees it without having chosen. */
export const placeSong = (turn: PlacingTurn, gap: number | null): RevealedTurn => ({
  ...turn,
  phase: 'revealed',
  gap,
});

/** Read from the song every time, so a year corrected after the solution counts. */
export function verdictOf(turn: RevealedTurn): Verdict {
  const { song, gap } = turn;
  if (gap === null || !isDated(song)) return 'void';
  const songs = songsOfTurn(turn);
  const isRight =
    isRightGap(songs, gap, song.year) ||
    (playerOfTurn(turn)?.decadeIsEnough && isSameDecade(songs, gap, song.year));
  return isRight ? 'right' : 'wrong';
}

/**
 * How many songs of the timeline are left of the song once it is placed right; null when it is not.
 * With only the decade right that is not the chosen gap, so that the timeline stays in year order.
 */
export function positionOf(turn: RevealedTurn): number | null {
  const { song, gap } = turn;
  if (gap === null || !isDated(song) || verdictOf(turn) !== 'right') return null;
  const songs = songsOfTurn(turn);
  if (isRightGap(songs, gap, song.year)) return gap;
  return songs.filter(({ year }) => Number(year) <= Number(song.year)).length;
}

/** The players with the song of this turn on the timeline, if it was placed right. */
export function playersAfter(turn: RevealedTurn): TimelinePlayer[] {
  const { song, players, playerId } = turn;
  const position = positionOf(turn);
  if (position === null || !isDated(song)) return players;
  const withSong = (songs: readonly DatedSong[]) => [
    ...songs.slice(0, position),
    song,
    ...songs.slice(position),
  ];
  return players.map((player) =>
    player.id === playerId ? { ...player, songs: withSong(player.songs) } : player,
  );
}

export const isTargetReached = ({
  players,
  target,
}: {
  players: readonly TimelinePlayer[];
  target: number;
}): boolean => players.some(({ songs }) => songs.length >= target);

/**
 * Who gets the next song; null when the game is over. Everybody finishes the round in which the
 * target was reached, and no round begins for which the playlist is too short.
 */
export function upNext(turn: RevealedTurn, deck: Deck): string | null {
  const { playerId, played, target } = turn;
  const fresh = countFresh(deck, played);
  if (verdictOf(turn) === 'void') return fresh ? playerId : null;
  const players = playersAfter(turn);
  const next = nextPlayerId(players, playerId);
  if (next !== players[0].id) return fresh ? next : null;
  return isTargetReached({ players, target }) || fresh < players.length ? null : next;
}

export function nextTurn(turn: RevealedTurn, deck: Deck, pick: Pick): TimelineGame {
  const players = playersAfter(turn);
  const { target, round, played } = turn;
  const playerId = upNext(turn, deck);
  const drawn = playerId === null ? null : draw(deck, played, pick);
  if (playerId === null || !drawn) return { phase: 'finished', target, players, round, played };
  const isNewRound = verdictOf(turn) !== 'void' && playerId === players[0].id;
  return {
    phase: 'placing',
    target,
    players,
    round: isNewRound ? round + 1 : round,
    playerId,
    ...drawn,
  };
}

/** Another song for the same player, for a video that does not play. */
export const skipSong = (turn: PlacingTurn, deck: Deck, pick: Pick): TimelineGame =>
  nextTurn(placeSong(turn, null), deck, pick);

/** Whoever has the most songs; several with a tie. */
export function winners(players: readonly TimelinePlayer[]): TimelinePlayer[] {
  const most = Math.max(...players.map(({ songs }) => songs.length));
  return players.filter(({ songs }) => songs.length === most);
}
