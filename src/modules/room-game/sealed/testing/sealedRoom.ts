/**
 * A sealed game on an in-memory transport for tests: host `h`, standby `s`, guest `g`
 * [ID: MODULE-ROOM-SEALED-TEST-ROOM]
 */
import type { RoomRole } from '../../roomPeerRegistry';
import { createMemoryTransport } from '../../roomTransport';
import { generateSealKeyPair, packPublicKey } from '../sealCrypto';
import { SealedRoomPeer, type SealedGame } from '../sealedRoomPeer';

interface State {
  hostId: string;
  ids: string[];
  secret: string;
  moves: number;
}
type Action = { type: 'DEAL'; ids: string[]; secret: string } | { type: 'MOVE' };
interface View {
  hostId: string;
  players: { id: string }[];
  seat: number | null;
  moves: number;
}

const GAME: SealedGame<State, Action, View> = {
  reducer: (state, action) =>
    action.type === 'DEAL'
      ? { ...state, ids: action.ids, secret: action.secret }
      : { ...state, moves: state.moves + 1 },
  allows: () => true,
  playerIds: (state) => state.ids,
  viewFor: ({ hostId, ids, moves }, seat) => ({
    hostId,
    players: ids.map((id) => ({ id })),
    seat,
    moves,
  }),
};

type Peer = SealedRoomPeer<State, Action, View>;
type Transport = ReturnType<typeof createMemoryTransport>;
interface Sent {
  kind: string;
  from: string;
  to?: string;
  box?: { iv: string; data: string };
}

export function table({ supported = true } = {}) {
  const t: Transport = createMemoryTransport();
  const sent: Sent[] = [];
  t.subscribe('c', (msg) => sent.push(msg as Sent));
  const pairs = new Map<string, Promise<CryptoKeyPair>>();
  const pairOf = (id: string) => {
    if (!pairs.has(id)) pairs.set(id, generateSealKeyPair());
    return pairs.get(id)!;
  };
  const known = async (id: string) => ({
    id,
    key: await packPublicKey((await pairOf(id)).publicKey),
  });
  /** What the party tells device `me` (`partyStandby.roleFor`); `before`: the previous host. */
  const roleOf = async (
    me: string,
    hostId: string,
    standbyId: string | null,
    before?: string,
  ): Promise<RoomRole> => {
    const to = me === hostId ? standbyId : me === before ? hostId : null;
    const from = me === hostId ? before : hostId;
    return {
      hostId,
      standbyId,
      mirrorTo: to ? await known(to) : null,
      mirrorFrom: from ? await known(from) : null,
    };
  };
  const make = (id: string, isHost: boolean): Peer => {
    const peer = new SealedRoomPeer(GAME, {
      transport: t,
      channel: 'c',
      playerId: id,
      isHost,
      initialState: { hostId: isHost ? id : '', ids: [], secret: '', moves: 0 },
      onChange: () => {},
      supported,
      keyPair: pairOf(id),
    });
    peer.start();
    return peer;
  };
  return {
    t,
    sent,
    make,
    pairOf,
    known,
    roleOf,
    mirrors: () => sent.filter((m) => m.kind === 'mirror'),
  };
}

export const settle = async (...peers: Peer[]) => {
  for (let i = 0; i < 12; i++) for (const p of peers) await p.idle();
};

/** Host `h`, its chosen standby `s` and guest `g` in a running game. */
export async function running(options?: { supported?: boolean }) {
  const room = table(options);
  const h = room.make('h', true);
  const s = room.make('s', false);
  const g = room.make('g', false);
  const all = [h, s, g];
  const devices: Record<string, Peer> = { h, s, g };
  /** The party names host and standby to the given devices (default: all). */
  const roles = async (host: string, standby: string | null, before?: string, to = 'hsg') => {
    const told = await Promise.all([...to].map((id) => room.roleOf(id, host, standby, before)));
    [...to].forEach((id, i) => devices[id].setRoomRole(told[i]));
  };
  await roles('h', 's');
  h.dispatch({ type: 'DEAL', ids: ['h', 's', 'g'], secret: 'pear' });
  h.dispatch({ type: 'MOVE' });
  await settle(...all);
  return { ...room, h, s, g, all, roles };
}
