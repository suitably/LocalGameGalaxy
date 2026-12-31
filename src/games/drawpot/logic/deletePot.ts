/**
 * Deletes a pot from its server and, once it is gone there, from this device's list
 * [ID: DRAWPOT-DELETE]
 *
 * A pot the server no longer has counts as deleted. Any other failure throws and keeps the entry,
 * which may hold the only host key.
 */
import { drawPotApi, DrawPotApiError, serverOf, type DrawPotBackend } from './api';
import { removeHosted, type HostedPot } from './localStore';

export async function deletePot(
  backend: DrawPotBackend,
  potId: string,
  adminKey: string,
): Promise<HostedPot[]> {
  try {
    await drawPotApi.remove(backend, potId, adminKey);
  } catch (e) {
    if (!(e instanceof DrawPotApiError && e.code === 'not_found')) throw e;
  }
  return removeHosted(potId, serverOf(backend));
}
