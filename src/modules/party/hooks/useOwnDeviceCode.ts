/**
 * The code other people see for this device when they decide about it [ID: HOOK-PARTY-DEVICE-CODE]
 */
import { useEffect, useState } from 'react';
import { universalPartyManager } from '../logic/universalPartyManager';

/** This device's code, `null` until it is known (or without WebCrypto). */
export function useOwnDeviceCode(): string | null {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void universalPartyManager.ownDeviceCode().then((own) => live && setCode(own));
    return () => {
      live = false;
    };
  }, []);
  return code;
}
