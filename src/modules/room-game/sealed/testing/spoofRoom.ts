/**
 * A sealed game with a member `m` who cheats, on an in-memory transport for tests
 * [ID: MODULE-ROOM-SEALED-SPOOF-ROOM]
 */
import { createMemoryTransport } from '../../roomTransport';
import { DeviceSeals } from '../deviceSeals';
import { SealChannel } from '../sealChannel';
import { generateSealKeyPair, packPublicKey, type SealedBox } from '../sealCrypto';
import { SealedRoomPeer, type SealedGame } from '../sealedRoomPeer';

interface State {
  ids: string[];
  helpers: Record<string, string>;
  moves: string[];
}
export type Action =
  | { type: 'DEAL'; ids: string[] }
  | { type: 'MOVE'; player: string }
  | { type: 'HELP'; player: string; helper: string };
interface View {
  players: { id: string }[];
  secret: string | null;
  moves: string[];
}
export interface Wire {
  kind: string;
  from: string;
  rev: number;
  epoch: number;
  hostKey: string;
  table: View;
  seats: Record<string, { sealed: SealedBox }>;
  box?: SealedBox;
}

export const GAME: SealedGame<State, Action, View> = {
  reducer: (state, action) => {
    if (action.type === 'DEAL') return { ...state, ids: action.ids };
    if (action.type === 'MOVE') return { ...state, moves: [...state.moves, action.player] };
    return { ...state, helpers: { ...state.helpers, [action.player]: action.helper } };
  },
  allows: (_state, action, from, hostId) =>
    action.type === 'DEAL' ? from === hostId : action.player === from,
  playerIds: (state) => state.ids,
  viewFor: ({ ids, moves }, seat) => ({
    players: ids.map((id) => ({ id })),
    secret: seat === null ? null : `secret of ${ids[seat]}`,
    moves,
  }),
  helpersOf: (state) => state.helpers,
};
export type Peer = SealedRoomPeer<State, Action, View>;

/** Host `h`, players `a` and `b`, and `m`: a member of the room who cheats. */
export async function room(channel = 'c') {
  const t = createMemoryTransport();
  const wire: Wire[] = [];
  t.subscribe(channel, (msg) => wire.push(msg as Wire));
  const pairs: Record<string, Promise<CryptoKeyPair>> = {};
  const keys: Record<string, string> = {};
  for (const id of ['h', 'a', 'b', 'm']) {
    pairs[id] = generateSealKeyPair();
    keys[id] = await packPublicKey((await pairs[id]).publicKey);
  }
  const heard: [string, string][] = [];
  const make = (id: string, isHost = false, keyPair = pairs[id], known = keys): Peer => {
    const peer = new SealedRoomPeer(GAME, {
      transport: t,
      channel,
      playerId: id,
      isHost,
      initialState: { ids: [], helpers: {}, moves: [] },
      onChange: () => {},
      keyPair,
      onKey: (player, key) => heard.push([player, key]),
    });
    peer.setKnownKeys(known);
    peer.start();
    return peer;
  };
  const peers = [make('h', true), make('a'), make('b')];
  const [h, a, b] = peers;
  const settle = async (...more: Peer[]) => {
    for (let i = 0; i < 10; i++) for (const p of [...peers, ...more]) await p.idle();
  };
  h.dispatch({ type: 'DEAL', ids: ['h', 'a', 'b'] });
  await settle();
  /** What the cheater can seal and open, saying it is `from`. */
  const cheat = (from: string) => {
    const seals = new DeviceSeals({ seals: new SealChannel(true, pairs.m), myId: from, channel });
    seals.setKnownKeys(keys);
    return seals;
  };
  const views = () => wire.filter((w) => w.kind === 'views').at(-1)!;
  const actions = () => wire.filter((w) => w.kind === 'action');
  return { t, h, a, b, make, settle, cheat, keys, pairs, heard, views, actions };
}
export const move = (player: string): Action => ({ type: 'MOVE', player });
