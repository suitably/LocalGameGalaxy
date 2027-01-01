/**
 * Chips in the game with timelines: counter, veto and discard pile. The app keeps count, the
 * players keep the rules; only a veto needs a chip [ID: GAME-TUNETRACE-CHIPS-LOGIC]
 */
import { insertByYear, isDated, isRightGap, timelineOf, verdictOf } from './gaps';
import type {
  ChipTable,
  DatedSong,
  PlacingTurn,
  RevealedTurn,
  TimelineGame,
  TimelinePlayer,
  Versus,
  VetoingTurn,
} from './types';

/** A turn in which the player can take a song from the pile. */
type ChipTurn = Versus<PlacingTurn | RevealedTurn>;

export const DEFAULT_CHIPS = 2;
export const START_CHIPS = [0, 1, 2, 3, 4, 5] as const;

export const dealChips = (players: readonly { id: string }[], count: number): ChipTable => ({
  held: Object.fromEntries(players.map(({ id }) => [id, count])),
  discarded: [],
});

const change = (chips: ChipTable, playerId: string, by: number): ChipTable => ({
  ...chips,
  held: { ...chips.held, [playerId]: Math.max(0, (chips.held[playerId] ?? 0) + by) },
});

/** Gives chips to a player, or takes them with a negative number; nobody has less than none. */
export const addChips = (game: TimelineGame, playerId: string, by: number): TimelineGame =>
  game.mode === 'versus' && game.chips
    ? { ...game, chips: change(game.chips, playerId, by) }
    : game;

/** Whether no chip lies on the gap and the player on turn did not choose it. */
const isFreeGap = (turn: VetoingTurn, gap: number): boolean =>
  gap !== turn.gap && turn.vetoes.every((veto) => veto.gap !== gap);

export const hasFreeGap = (turn: VetoingTurn): boolean =>
  turn.vetoes.length < timelineOf(turn, turn.playerId).length;

/** Moves one chip of the player to the gap; nothing happens without a chip or on a taken gap. */
export function placeVeto(turn: VetoingTurn, playerId: string, gap: number): VetoingTurn {
  if (!turn.chips.held[playerId] || !isFreeGap(turn, gap)) return turn;
  return {
    ...turn,
    chips: change(turn.chips, playerId, -1),
    vetoes: [...turn.vetoes, { playerId, gap }],
  };
}

/** The chip on the gap goes back to its player. */
export function takeBackVeto(turn: VetoingTurn, gap: number): VetoingTurn {
  const veto = turn.vetoes.find((placed) => placed.gap === gap);
  if (!veto) return turn;
  return {
    ...turn,
    chips: change(turn.chips, veto.playerId, 1),
    vetoes: turn.vetoes.filter((placed) => placed !== veto),
  };
}

/**
 * Who gets the song: the player on turn when right, else whoever has a chip on a right gap; null
 * when nobody was right. Next to a song of the same year two gaps are right: the first veto wins.
 */
export function resolveVetoes(turn: Versus<RevealedTurn>): string | null {
  const { song, playerId, vetoes } = turn;
  const verdict = verdictOf(turn);
  if (verdict === 'right') return playerId;
  if (verdict === 'void' || !isDated(song)) return null;
  const timeline = timelineOf(turn, playerId);
  return vetoes.find(({ gap }) => isRightGap(timeline, gap, song.year))?.playerId ?? null;
}

/** The pile before anything was taken since the solution; the song of this turn is on top. */
function pileOf(turn: ChipTurn): readonly DatedSong[] {
  const earlier = turn.chips?.discarded ?? [];
  if (turn.phase === 'placing' || !turn.chips || !isDated(turn.song)) return earlier;
  const isOut = verdictOf(turn) === 'wrong' && resolveVetoes(turn) === null;
  return isOut ? [turn.song, ...earlier] : earlier;
}

/** The songs the player on turn can take, the newest first. */
export const discardPile = (turn: ChipTurn): readonly DatedSong[] =>
  turn.phase === 'placing'
    ? pileOf(turn)
    : pileOf(turn).filter(({ youtubeId }) => !turn.taken.includes(youtubeId));

const takeSongs = (
  { players, playerId }: ChipTurn,
  songs: readonly DatedSong[],
): TimelinePlayer[] =>
  players.map((player) =>
    player.id === playerId
      ? { ...player, songs: songs.reduce<readonly DatedSong[]>(insertByYear, player.songs) }
      : player,
  );

/**
 * The player on turn takes a song from the pile. After the solution it is only noted: the gaps of
 * this turn count the songs as they were, and a corrected year can still change who was right.
 */
export function takeDiscarded<T extends ChipTurn>(turn: T, youtubeId: string): T {
  const song = discardPile(turn).find((discarded) => discarded.youtubeId === youtubeId);
  if (!song || !turn.chips) return turn;
  if (turn.phase === 'revealed') return { ...turn, taken: [...turn.taken, youtubeId] };
  const discarded = turn.chips.discarded.filter((other) => other !== song);
  return { ...turn, players: takeSongs(turn, [song]), chips: { ...turn.chips, discarded } };
}

/** The players with the songs taken since the solution on the timeline of the player on turn. */
export const withTaken = (turn: Versus<RevealedTurn>): TimelinePlayer[] =>
  turn.taken.length
    ? takeSongs(
        turn,
        pileOf(turn).filter(({ youtubeId }) => turn.taken.includes(youtubeId)),
      )
    : turn.players;

/** The chips for the next turn: those on gaps are spent, unless the song does not count. */
export function chipsAfter(turn: Versus<RevealedTurn>): ChipTable | null {
  if (!turn.chips) return null;
  const chips = { ...turn.chips, discarded: discardPile(turn) };
  return verdictOf(turn) === 'void'
    ? turn.vetoes.reduce((now, { playerId }) => change(now, playerId, 1), chips)
    : chips;
}
