/**
 * The join data a standby host announces [ID: LOGIC-PARTY-HOST-JOIN] (ADR-0015)
 *
 * A leaf file: roster, session and handover logic all need the check.
 */

import type { PartyRoomState } from './universalPartyManager';

/** Characters of an address list, a port and a base64url hash; length keeps presence small. */
const HOST_JOIN = /^[A-Za-z0-9._:\-[\],]{8,400}$/;

/** True for a plausible listener join value (ADR-0014 path A `wd`); it is opaque here. */
export const isHostJoin = (value: unknown): value is string =>
  typeof value === 'string' && HOST_JOIN.test(value);

/** The device the current host chose as its standby, while it could host; else `null`. */
export function chosenStandbyId(
  state: Pick<PartyRoomState, 'hostId' | 'hostEpoch' | 'players' | 'standby'>,
): string | null {
  const { standby, hostId, hostEpoch = 0 } = state;
  if (!standby?.id || standby.epoch !== hostEpoch || standby.id === hostId) return null;
  const player = state.players.find((p) => p.id === standby.id);
  return isHostJoin(player?.hostJoin) ? standby.id : null;
}
