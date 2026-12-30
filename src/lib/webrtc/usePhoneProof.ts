import { useCallback, useRef, type RefObject } from 'react';
import { sendIdentity } from './clientCandidatePeer';
import { trackerProof, type DeviceProof } from './logic/deviceSecrets';
import type { ClientIdentity } from './logic/wireMessages';
import type { PartyCertificate } from './partyCertificate';
import type { RtcPeer } from './rtcPeer';
import type { TrackerPeer } from './trackerTypes';

export interface PhoneProofOptions {
  /** Callback to obtain player identity info (name, color hue, persistent deviceId). */
  getIdentity?: () => ClientIdentity;
  /**
   * Makes the phone prove its device id to the host (`logic/deviceSecrets.ts`), with this
   * certificate or, where it is `null`, with its secret.
   */
  getCertificate?: (partyId: string) => Promise<PartyCertificate | null>;
}

interface PhoneProof {
  certificate?: RTCCertificate;
  proof: DeviceProof;
}

/** What `useWebRTCClient` shows the hosts of its current search, and tells the one it found. */
export function usePhoneProof(optionsRef: RefObject<PhoneProofOptions>) {
  const ownRef = useRef<PhoneProof>({ proof: {} });

  /** For a new search; the caller sets the result as `ownRef.current` if the search still runs. */
  const loadProof = useCallback(
    async (partyId: string): Promise<PhoneProof> => {
      const { getCertificate } = optionsRef.current;
      if (!getCertificate) return { proof: {} };
      const own = await getCertificate(partyId);
      return { certificate: own?.certificate, proof: trackerProof(partyId, own?.fingerprint) };
    },
    [optionsRef],
  );

  const identify = useCallback(
    (peer: RtcPeer, trackerPeer?: TrackerPeer) => {
      const identity = optionsRef.current.getIdentity?.();
      sendIdentity(peer, identity && { ...identity, ...ownRef.current.proof }, trackerPeer);
    },
    [optionsRef],
  );

  return { ownRef, loadProof, identify };
}
