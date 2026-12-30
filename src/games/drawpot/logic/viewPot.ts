/**
 * Asks for a pot as this device's participant [ID: DRAWPOT-VIEW-POT]
 *
 * A pot this device has no id for is asked without one; the answer says whether the device id has
 * to be tried (`mayHoldOlderDraws`). Otherwise the pot gets its own id, and the answer already
 * holds: nothing is drawn under a new id.
 */
import { storedDeviceId } from '../../../lib/deviceIdentity';
import { drawPotApi, serverOf, type DrawPotBackend, type DrawPotPublicView } from './api';
import { mayHoldOlderDraws, ownParticipantId, participantIdFor } from './participantId';

export async function viewPot(backend: DrawPotBackend, potId: string): Promise<DrawPotPublicView> {
  const server = serverOf(backend);
  const known = participantIdFor(potId, server);
  const view = await drawPotApi.view(backend, potId, known);
  if (known) return view;
  const deviceId = storedDeviceId();
  // another tab may have drawn meanwhile
  const id =
    participantIdFor(potId, server) ??
    (deviceId && mayHoldOlderDraws(view, server) ? deviceId : undefined);
  // on a full storage the own id is the device id, which may have drawn before the last reload
  if (!id && ownParticipantId(potId, server) !== deviceId) return view;
  return drawPotApi.view(backend, potId, id ?? deviceId);
}
