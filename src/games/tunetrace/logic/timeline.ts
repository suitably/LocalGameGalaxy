/**
 * The game with timelines: every player puts songs between the years they already have
 * [ID: GAME-TUNETRACE-TIMELINE-LOGIC]
 */
import { nextPlayerId } from '../../../modules/pass-and-play';
import { chipsAfter, dealChips, resolveVetoes, withTaken } from './chips';
import { insertAt, insertByYear, isDated, verdictOf } from './gaps';
import { drawFromPlaylist, songsOf, type Pick } from './round';
import type {
  Deck,
  PlacingTurn,
  RevealedTurn,
  TimelineGame,
  TimelinePlayer,
  VetoingTurn,
} from './types';

export const TARGETS = [5, 7, 10, 15] as const;
export const DEFAULT_TARGET = 10;
export const MAX_TIMELINE_PLAYERS = 8;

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

/**
 * Everybody gets a first song, then the first player's turn begins; null with too few songs.
 * `startChips` is null for a game without chips.
 */
export function startTimelineGame(
  deck: Deck,
  players: readonly Omit<TimelinePlayer, 'songs'>[],
  target: number,
  pick: Pick,
  startChips: number | null = null,
): PlacingTurn | null {
  if (!players.length || countFresh(deck) < songsNeeded(players.length, target)) return null;
  let played: readonly string[] = [];
  const dealt = players.map((player): TimelinePlayer => {
    const first = draw(deck, played, pick);
    played = first?.played ?? played;
    return { ...player, songs: first && isDated(first.song) ? [first.song] : [] };
  });
  const turn = draw(deck, played, pick);
  const chips = startChips === null ? null : dealChips(players, startChips);
  return (
    turn && {
      phase: 'placing',
      target,
      players: dealt,
      round: 1,
      chips,
      playerId: dealt[0].id,
      ...turn,
    }
  );
}

/** The choice of the player on turn; with chips the others can object before the solution. */
export const placeSong = (turn: PlacingTurn, gap: number): VetoingTurn | RevealedTurn => {
  const { chips, players } = turn;
  return chips && players.length > 1
    ? { ...turn, chips, phase: 'vetoing', gap, vetoes: [] }
    : { ...turn, phase: 'revealed', gap, vetoes: [], taken: [] };
};

/** Shows the solution; without a chosen gap the song does not count. */
export const showSolution = (turn: PlacingTurn | VetoingTurn): RevealedTurn => ({
  ...turn,
  phase: 'revealed',
  gap: turn.phase === 'vetoing' ? turn.gap : null,
  vetoes: turn.phase === 'vetoing' ? turn.vetoes : [],
  taken: [],
});

/** The players with the song of this turn on the timeline of whoever placed it right. */
export function playersAfter(turn: RevealedTurn): TimelinePlayer[] {
  const { song, gap, playerId } = turn;
  const winner = resolveVetoes(turn);
  const players = withTaken(turn);
  if (winner === null || gap === null || !isDated(song)) return players;
  return players.map((player) => {
    if (player.id !== winner) return player;
    // Without other songs taken, the song stays in the very gap the player chose.
    const isOwnGap = winner === playerId && !turn.taken.length;
    const songs = isOwnGap ? insertAt(player.songs, song, gap) : insertByYear(player.songs, song);
    return { ...player, songs };
  });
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
  const chips = chipsAfter(turn);
  if (playerId === null || !drawn) {
    return { phase: 'finished', target, players, round, played, chips };
  }
  const isNewRound = verdictOf(turn) !== 'void' && playerId === players[0].id;
  return {
    phase: 'placing',
    target,
    players,
    round: isNewRound ? round + 1 : round,
    chips,
    playerId,
    ...drawn,
  };
}

/** Another song for the same player, for a video that does not play; chips on gaps go back. */
export const skipSong = (turn: PlacingTurn | VetoingTurn, deck: Deck, pick: Pick): TimelineGame =>
  nextTurn({ ...showSolution(turn), gap: null }, deck, pick);

/** Whoever has the most songs; several with a tie. */
export function winners(players: readonly TimelinePlayer[]): TimelinePlayer[] {
  const most = Math.max(...players.map(({ songs }) => songs.length));
  return players.filter(({ songs }) => songs.length === most);
}
