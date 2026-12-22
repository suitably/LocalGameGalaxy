/**
 * Notices a player who is (back) in the room [ID: MOD-PARTY-PLAYER-RETURNS]
 *
 * Fed with the ids present now; true when one of them was not present the last time. The first
 * call counts as a return for everyone there.
 */
export function createReturnWatch(): (present: readonly string[]) => boolean {
  let before = new Set<string>();
  return (present) => {
    const returned = present.some((id) => !before.has(id));
    before = new Set(present);
    return returned;
  };
}
