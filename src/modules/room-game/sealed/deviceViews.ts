/**
 * Which device sees what in a sealed game [ID: MODULE-ROOM-DEVICE-VIEWS]
 */
import type { DeviceSeals } from './deviceSeals';
import type { HandledMoves } from './earlyMoves';
import type { DeviceViews, SealedGame, SealedMessageOf, SealedViews } from './sealedMessages';

/** What player `id` may see: its seat if it has one, else the table, and whom it helps. */
export function viewsOf<S, A, V>(game: SealedGame<S, A, V>, state: S, id: string): DeviceViews<V> {
  const ids = game.playerIds(state);
  const seat = ids.indexOf(id);
  const help: Record<string, V> = {};
  for (const [helped, by] of Object.entries(game.helpersOf?.(state) ?? {})) {
    const helpedSeat = ids.indexOf(helped);
    if (by === id && helpedSeat >= 0) help[helped] = game.viewFor(state, helpedSeat);
  }
  const view = game.viewFor(state, seat >= 0 ? seat : null);
  return Object.keys(help).length > 0 ? { view, help } : { view };
}

type Run = { rev: number; epoch?: number };
type Seats<A, V> = SealedMessageOf<'views', A, V>['seats'];

/** Boxes for people who only watch; anyone can invent ids, and each box makes the message longer. */
export const MAX_ONLOOKERS = 20;

/** Who gets a box: everyone who plays or helps, and the onlookers known longest. */
function receivers<S, A, V>(game: SealedGame<S, A, V>, state: S, known: string[]): string[] {
  const playing = new Set([
    ...game.playerIds(state),
    ...Object.values(game.helpersOf?.(state) ?? {}),
  ]);
  const onlookers = known.filter((id) => !playing.has(id)).slice(0, MAX_ONLOOKERS);
  return [...known.filter((id) => playing.has(id)), ...onlookers];
}

/** The views of every player who gets a box, sealed for that player's device. */
async function sealSeats<S, A, V>(
  game: SealedGame<S, A, V>,
  state: S,
  devices: DeviceSeals,
  run: Run,
  handled: HandledMoves,
): Promise<Seats<A, V>> {
  const seats: Seats<A, V> = {};
  for (const id of receivers(game, state, devices.others())) {
    const body: SealedViews<V> = { ...viewsOf(game, state, id), ...run, handled: handled.by(id) };
    const box = await devices.seal('views', id, body);
    if (box) seats[id] = { sealed: box };
  }
  return seats;
}

/** Without sealing: the views of the players who see more than the table, but the host's own. */
function clearSeats<S, A, V>(
  game: SealedGame<S, A, V>,
  state: S,
  hostId: string,
  handled: HandledMoves,
): Seats<A, V> {
  const ids = [...game.playerIds(state), ...Object.values(game.helpersOf?.(state) ?? {})];
  const others = ids.filter((id) => id !== hostId);
  const views = (id: string) => ({ ...viewsOf(game, state, id), handled: handled.by(id) });
  return Object.fromEntries(others.map((id) => [id, { clear: views(id) }]));
}

/** Host `from`: the message with every device's views; `devices` is `null` where it cannot seal. */
export async function sealViews<S, A, V>(
  game: SealedGame<S, A, V>,
  state: S,
  from: string,
  devices: DeviceSeals | null,
  run: Run,
  handled: HandledMoves,
): Promise<SealedMessageOf<'views', A, V>> {
  const seats = devices
    ? await sealSeats(game, state, devices, run, handled)
    : clearSeats(game, state, from, handled);
  return { kind: 'views', from, ...run, table: game.viewFor(state, null), seats };
}

/**
 * What `msg` shows player `id`, or `null` if that is missing or not proven. Without `devices`, or
 * without the sender's key, there is nothing to check it with.
 */
export async function openViews<A, V>(
  msg: SealedMessageOf<'views', A, V>,
  id: string,
  devices: DeviceSeals | null,
): Promise<DeviceViews<V> | null> {
  const mine = Object.hasOwn(msg.seats, id) ? msg.seats[id] : undefined;
  if (!devices?.keyOf(msg.from)) {
    if (mine) return 'clear' in mine ? mine.clear : null;
    return isSeated(msg.table, id) ? null : { view: msg.table };
  }
  if (!mine || !('sealed' in mine)) return null;
  const views = await devices.open<SealedViews<V>>('views', msg.from, mine.sealed);
  // What stands outside the box is only a claim.
  return views && views.rev === msg.rev && views.epoch === msg.epoch ? views : null;
}

/**
 * Whether a box for player `id` that did not open is from the known host all the same: the host
 * sealed it for another device, which is this player to it.
 */
export function isForOtherDevice<A, V>(
  msg: SealedMessageOf<'views', A, V>,
  id: string,
  devices: DeviceSeals | null,
): boolean {
  const known = devices?.keyOf(msg.from);
  return known !== undefined && msg.hostKey === known && Object.hasOwn(msg.seats, id);
}

/** A device whose id has a seat waits for its own view instead of showing the table. */
function isSeated(table: unknown, id: string): boolean {
  const players = (table as { players?: { id: string }[] } | null)?.players;
  return Array.isArray(players) && players.some((p) => p.id === id);
}
