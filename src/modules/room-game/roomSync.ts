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
  /** Snapshots only: the newest host run (epoch) the copy came from, so a resuming host starts above it. */
  epoch?: number;
}

/** Host side: applies a guest's action if allowed; returns the next host state or `null`. */
export function hostApply<S, A>(
  host: RoomHost<S>,
  action: A,
  from: string,
  reducer: (state: S, action: A) => S,
  authorize: (state: S, action: A, from: string) => boolean,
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

/**
 * A new host run's epoch: its start time, strictly rising within this app session and above every
 * epoch this device has seen (`noteSeenEpoch`, or `seen` from a resumed snapshot). So a host that
 * takes over with a clock behind the old host's still starts a newer run, and an older epoch never
 * has to win.
 */
export function nextHostEpoch(now: number = Date.now(), seen?: number): number {
  lastEpoch = Math.max(now, lastEpoch + 1, seen === undefined ? 0 : seen + 1);
  return lastEpoch;
}

/** Shortest gap between two answers of a host to a rival run (`rivalRun`). */
export const RIVAL_ANSWER_MS = 1000;

/**
 * Side of the party's host: another device runs the same game with `epoch` (an old host that came
 * back and does not know yet that it was replaced). Returns a newer epoch for this run if the
 * rival's is ahead, so guests follow the party's host again; `null` if there is nothing to do.
 */
export function rivalRun(own: number | undefined, rival: number | undefined): number | null {
  if (rival === undefined || rival <= (own ?? 0)) return null;
  return nextHostEpoch(Date.now(), rival);
}

/** Guest side: remembers a host run it followed, so a later host run of this device starts above it. */
export function noteSeenEpoch(epoch?: number): void {
  if (epoch !== undefined && epoch > lastEpoch) lastEpoch = epoch;
}

/**
 * Guest side: whether `incoming` is newer (1), the same (0) or older (-1) than `current`. Within
 * one host run (or when either side has no epoch: older clients) the rev decides. Between runs the
 * later epoch always wins, whatever the revs: a restarted host at rev 0 is followed, and late
 * states of a replaced run are rejected. Hosts never start below a run they saw (`nextHostEpoch`).
 */
export function revisionOrder(current: RoomRevision, incoming: RoomRevision): -1 | 0 | 1 {
  const { epoch } = incoming;
  if (epoch === undefined || current.epoch === undefined || epoch === current.epoch) {
    return incoming.rev > current.rev ? 1 : incoming.rev === current.rev ? 0 : -1;
  }
  return epoch > current.epoch ? 1 : -1;
}
