/**
 * Host-run game state for a party room [ID: MOD-ROOM-GAME-SYNC]
 *
 * One device (the party host) owns the state and runs the game's pure reducer; every other
 * device only sends actions and shows the state it receives. Messages carry the sender's
 * player id, so the host can refuse an action for someone else's sheet (`authorize`), and a
 * revision number, so a late or echoed state never overwrites a newer one.
 *
 * Each host run also stamps its states with an `epoch` (its start time): a host that restarts
 * without a snapshot counts from rev 0 again, and guests must follow it instead of waiting for a
 * rev above the one they hold. Messages without `epoch` (older clients) compare by rev only.
 */

export type RoomMessage<S, A> =
  | { kind: 'hello'; from: string }
  | { kind: 'action'; from: string; action: A }
  | { kind: 'state'; from: string; rev: number; state: S; epoch?: number };

export interface RoomHost<S> {
  state: S;
  rev: number;
}

/** Host side: applies a guest's action if allowed; returns the next host state or `null`. */
export function hostApply<S, A>(
  host: RoomHost<S>,
  action: A,
  from: string,
  reducer: (state: S, action: A) => S,
  authorize: (state: S, action: A, from: string) => boolean = () => true,
): RoomHost<S> | null {
  if (!authorize(host.state, action, from)) return null;
  const next = reducer(host.state, action);
  return next === host.state ? null : { state: next, rev: host.rev + 1 };
}

/** Guest side: takes an incoming state only when it is newer than the one shown. */
export function guestAccept(currentRev: number, incomingRev: number): boolean {
  return incomingRev > currentRev;
}

/** Where a state stands in a host's history: its run (`epoch`, absent from older clients) and rev. */
export interface RoomRevision {
  rev: number;
  epoch?: number;
}

let lastEpoch = 0;

/** A new host run's epoch: its start time, strictly rising within this app session. */
export function nextHostEpoch(now: number = Date.now()): number {
  lastEpoch = Math.max(now, lastEpoch + 1);
  return lastEpoch;
}

/**
 * Guest side: whether `incoming` is newer (1), the same (0) or older (-1) than `current`. Within
 * one host run (or without epochs) the rev decides. A different run is newer when it started
 * later, or carries a higher rev (a host that took over with a clock behind the old one's), but
 * never once this guest has left it (`retired`): late states of a replaced run stay rejected.
 */
export function revisionOrder(
  current: RoomRevision,
  incoming: RoomRevision,
  retired: ReadonlySet<number>,
): -1 | 0 | 1 {
  const { epoch } = incoming;
  if (epoch === undefined || current.epoch === undefined || epoch === current.epoch) {
    return incoming.rev > current.rev ? 1 : incoming.rev === current.rev ? 0 : -1;
  }
  if (retired.has(epoch)) return -1;
  return epoch > current.epoch || incoming.rev > current.rev ? 1 : -1;
}

/** Guest side: the retired runs after moving from `from` to `to` (the run left behind joins). */
export function retireEpoch(retired: Set<number>, from?: number, to?: number): void {
  if (from !== undefined && to !== undefined && from !== to) retired.add(from);
}
