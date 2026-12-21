/**
 * Host-side authorization helpers for room games [ID: MOD-ROOM-GAME-AUTHORIZE]
 *
 * `authorize` is required for every room: the host runs it before reducing a guest's action.
 * These helpers cover what the games repeat (host check, "only the host", "only for yourself");
 * `allowAll` is the explicit opt-out.
 */

/** Host-side check that `from` may perform `action` in `state`. */
export type RoomAuthorize<S, A> = (state: S, action: A, from: string) => boolean;

/** A rule that decides for the actions it knows and returns `undefined` for the rest. */
export type RoomRule<S, A> = (state: S, action: A, from: string) => boolean | undefined;

/** Explicit "every sender may do everything" (rooms without secrets or turns to protect). */
export const allowAll = (): boolean => true;

/** Explicit "nobody may act here" (a device that only follows, never hosts). */
export const denyAll = (): boolean => false;

/** Whether `from` is the room's host. */
export const isHostSender = (hostId: string | undefined, from: string): boolean => from === hostId;

/** Host, or anyone while no host is set yet (a room that has not been claimed). */
export const isHostOrUnclaimed = (hostId: string | undefined, from: string): boolean =>
  !hostId || from === hostId;

/** Rule: actions of these types come from the host only; other actions are not decided. */
export function hostOnly<S extends { hostId?: string }, A extends { type: string }>(
  types: readonly A['type'][],
): RoomRule<S, A> {
  return (state, action, from) =>
    types.includes(action.type) ? isHostSender(state.hostId, from) : undefined;
}

/** Rule: actions of these types name the acting player (`playerId`); it must be the sender. */
export function selfOnly<S, A extends { type: string }>(
  types: readonly A['type'][],
  actorOf: (action: A) => string,
): RoomRule<S, A> {
  return (_state, action, from) =>
    types.includes(action.type) ? actorOf(action) === from : undefined;
}

/** The first rule that decides wins; an action no rule knows is refused. */
export function combine<S, A>(...rules: RoomRule<S, A>[]): RoomAuthorize<S, A> {
  return (state, action, from) => {
    for (const rule of rules) {
      const verdict = rule(state, action, from);
      if (verdict !== undefined) return verdict;
    }
    return false;
  };
}
