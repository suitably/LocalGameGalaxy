/**
 * The codes people compare when they decide about a device [ID: HOOK-PARTY-DEVICE-CODE]
 */
import { useEffect, useState } from 'react';
import { deviceCode } from '../logic/deviceCode';
import { universalPartyManager, type UnknownDevice } from '../logic/universalPartyManager';

/** The code of `device` in the room, or of this device; `null` until known (no WebCrypto: never). */
function useCode(roomId: string | null, device?: UnknownDevice): string | null {
  const { id, key } = device ?? {};
  const what = JSON.stringify([roomId, id, key]);
  const [loaded, setLoaded] = useState<{ what: string; code: string | null } | null>(null);
  useEffect(() => {
    if (!roomId) return;
    let live = true;
    const code =
      id !== undefined && key !== undefined
        ? deviceCode(roomId, id, key)
        : universalPartyManager.ownDeviceCode(roomId);
    void code.then((value) => live && setLoaded({ what, code: value }));
    return () => {
      live = false;
    };
  }, [roomId, id, key, what]);
  // Never the code of what was asked before.
  return loaded?.what === what ? loaded.code : null;
}

/** This device's code in the room it is in. */
export const useOwnDeviceCode = (): string | null => useCode(universalPartyManager.getRoomId());

/** The code of a device this device's user decides about. */
export const useDeviceCode = (roomId: string, device: UnknownDevice): string | null =>
  useCode(roomId, device);
