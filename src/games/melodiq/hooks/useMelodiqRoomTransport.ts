import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createClientPeerTransport,
  createHostPeerTransport,
  type DisposableRoomTransport,
  type PeerClientLike,
  type RoomTransport,
} from '../../../modules/room-game';
import { HOST_DEVICE_ID } from '../../../lib/webrtc';
import { useWebRTC } from '../audio/webRTCContextCore';

/** Room game key of every Melodiq room event channel (`melodiq_<roomId>_live`). */
export const MELODIQ_GAME_KEY = 'melodiq';

/** Everything `useRoomEvents({ gameKey: MELODIQ_GAME_KEY, roomId, transport })` needs. */
export interface MelodiqRoomTransport {
  transport: RoomTransport;
  /** The Melodiq party id (also the WebRTC room code). */
  roomId: string;
  /** This device's id on the wire: the sender's `from` and the address of replies (`to`). */
  selfId: string;
}

/** Phone side: the link to the host as `PhoneClientEngine` gets it from `usePhoneConnection`. */
interface PhoneRoomInput {
  link: PeerClientLike;
  roomId: string;
  /** The id the host sees for this phone (`identify` deviceId). */
  selfId: string;
  isConnected: boolean;
}

/**
 * Phone side: a client peer transport around the host link, or null until connected. Call it
 * once (in `PhoneClientEngine`) and share the result with `PhoneRoomTransportProvider`.
 */
export function usePhoneRoomTransport({
  link,
  roomId,
  selfId,
  isConnected,
}: PhoneRoomInput): MelodiqRoomTransport | null {
  const active = isConnected && roomId !== '';
  const transport = useMemo(
    () => (active ? createClientPeerTransport(link, { selfId }) : null),
    // `link` is rebuilt every render by the caller; its methods are stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- link object is unstable, its methods are the real deps
    [active, selfId, link.send, link.onMessage],
  );
  useEffect(() => () => transport?.dispose(), [transport]);
  return useMemo(
    () => (transport ? { transport, roomId, selfId } : null),
    [transport, roomId, selfId],
  );
}

const PhoneRoomContext = createContext<MelodiqRoomTransport | null>(null);

/** Phone side: makes the engine's transport reachable for hooks below it. */
export const PhoneRoomTransportProvider = ({
  value,
  children,
}: {
  value: MelodiqRoomTransport | null;
  children: ReactNode;
}) => createElement(PhoneRoomContext.Provider, { value }, children);

/**
 * Phone side only: the engine's transport (null on the host and until connected). For hooks that
 * run on both sides but act only on a phone, without building a second host transport.
 */
export function usePhoneRoom(): MelodiqRoomTransport | null {
  return useContext(PhoneRoomContext);
}

/**
 * Host side: a host peer transport over the WebRTC manager; null without a manager and in the
 * first render with a new one. The effect that disposes the transport also creates it: StrictMode
 * (`npm run dev`) runs cleanup and effect once more after a mount, and a transport from `useMemo`
 * stayed disposed after that (#1275). A layout effect, so the transport is there before the paint.
 */
function useHostRoomTransport(): MelodiqRoomTransport | null {
  const { manager, partyId } = useWebRTC();
  const [transport, setTransport] = useState<DisposableRoomTransport | null>(null);
  useLayoutEffect(() => {
    if (!manager) return;
    const created = createHostPeerTransport(manager);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the transport listens on the manager from its creation on, so it must be created here
    setTransport(created);
    return () => {
      created.dispose();
      setTransport(null);
    };
  }, [manager]);
  return useMemo(
    () => (transport && partyId ? { transport, roomId: partyId, selfId: HOST_DEVICE_ID } : null),
    [transport, partyId],
  );
}

/**
 * The room transport for the current Melodiq screen: on the host the transport over the
 * `WebRTCHostManager`, on a phone the one `PhoneClientEngine` provides. Null until connected.
 * Use as `useRoomEvents({ gameKey: MELODIQ_GAME_KEY, roomId, transport, enabled: !!room, … })`.
 */
export function useMelodiqRoomTransport(): MelodiqRoomTransport | null {
  const host = useHostRoomTransport();
  const phone = useContext(PhoneRoomContext);
  return host ?? phone;
}
