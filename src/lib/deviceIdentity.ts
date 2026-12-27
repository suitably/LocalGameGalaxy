/**
 * Stable id of this device/browser profile [ID: LIB-DEVICE-IDENTITY]
 *
 * Created once and kept in storage. It says which player seats this device plays; unlike the
 * ntfy topic it never changes when notification settings change. Not a secret: the other players
 * of a game receive it with the seats.
 */
import { storage, STORAGE_KEYS } from './storage';
import { generateUUID } from './uuid';

/** The id if this device already has one, else ''. */
export const storedDeviceId = (): string => storage.get(STORAGE_KEYS.DEVICE_ID);

export function getDeviceId(): string {
  let id = storedDeviceId();
  if (!id) {
    id = `dev_${generateUUID()}`;
    storage.set(STORAGE_KEYS.DEVICE_ID, id);
  }
  return id;
}
