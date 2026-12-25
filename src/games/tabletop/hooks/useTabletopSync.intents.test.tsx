// @vitest-environment happy-dom
/** #1763, #1726: a phone applies only what the host will accept, and drags may cross zones. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TabletopSyncAction, TabletopSyncEnvelope } from '../logic/syncProtocol';
import type { TabletopGameDefinition, TabletopWidget } from '../logic/types';
import type { TabletopAction } from '../logic/tabletopReducer';
import { useTabletopSync } from './useTabletopSync';

const channel = vi.hoisted(() => ({
  receive: (() => {}) as (e: TabletopSyncEnvelope) => void,
  publish: (() => {}) as (e: TabletopSyncEnvelope) => void,
}));
vi.mock('../../../modules/sync', () => ({
  MqttMailboxService: class {
    onMissed = () => () => {};
  },
  useMultiChannelSync: (o: { onMessage: (e: TabletopSyncEnvelope) => void }) => {
    channel.receive = o.onMessage;
    return { publish: channel.publish };
  },
}));
vi.mock('../../../modules/party', () => ({
  universalPartyManager: { getRoomState: () => null, getMyPlayerId: () => 'p' },
}));
vi.mock('../../../modules/room-game', () => ({ createStarAwareMailbox: () => ({}) }));
vi.mock('../logic/privateHandChannel', () => ({
  PrivateHandChannel: class {
    forgetSeatKeys() {}
    async publicKey() {}
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const w = (id: string, extra: object) =>
  ({ id, x: 0, y: 0, width: 10, height: 10, zIndex: 1, ...extra }) as unknown as TabletopWidget;
const game = (tokenX = 0): TabletopGameDefinition =>
  ({
    id: 'g',
    table: { width: 1000, height: 1000 },
    widgets: {
      token: w('token', { type: 'token', x: tokenX }),
      theirButton: w('theirButton', { type: 'button', ownerSeat: 1, routine: [] }),
      s0: w('s0', { type: 'seat', index: 0 }),
      s1: w('s1', { type: 'seat', index: 1, turn: true }),
    },
    hiddenZones: { z1: { id: 'z1', x: 500, y: 0, width: 100, height: 100, ownerSeat: 1 } },
  }) as unknown as TabletopGameDefinition;

let dispatched: TabletopAction[];
let send: React.Dispatch<TabletopAction>;
const dispatch: React.Dispatch<TabletopAction> = (a) => dispatched.push(a);
function Device({ isHost, state }: { isHost: boolean; state: TabletopGameDefinition }) {
  const { syncedDispatch } = useTabletopSync({
    roomId: 'room',
    isHost,
    game: state,
    dispatch,
    seat: isHost ? null : 0,
  });
  useEffect(() => {
    send = syncedDispatch;
  });
  return null;
}

let root: Root;
let sent: TabletopSyncAction[];
const show = (isHost: boolean, state = game()) =>
  act(async () => root.render(<Device isHost={isHost} state={state} />));
const intents = () => sent.filter((a) => a.type === 'INTENT');
const move = (x: number, gesture: string): TabletopAction => ({
  type: 'MOVE_WIDGET',
  payload: { id: 'token', x, y: 0, gesture },
});

beforeEach(() => {
  sent = [];
  dispatched = [];
  channel.publish = (e) => sent.push(e.action);
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

describe('a phone', () => {
  it('neither shows nor sends what the host would reject', async () => {
    await show(false);
    send({ type: 'RUN_ROUTINE', payload: { buttonId: 'theirButton', now: 1 } });
    send({ type: 'NEXT_TURN', payload: {} });
    send({ type: 'DELETE_WIDGETS', payload: { ids: ['token'] } });
    expect(dispatched).toEqual([]);
    expect(intents()).toEqual([]);
  });

  it('applies and sends its own moves; a seat chip stays on the device', async () => {
    await show(false);
    send(move(5, 'g'));
    expect(dispatched).toHaveLength(1);
    expect(intents()).toHaveLength(1);
    send({ type: 'SELECT_SEAT', payload: { seatId: 's0' } });
    send({ type: 'FINISH_ANIMATION', payload: { animationId: 'x' } });
    expect(dispatched).toHaveLength(3);
    expect(intents()).toHaveLength(1);
  });

  it('drags a piece into or across a foreign hidden zone, but takes nothing out of it', async () => {
    await show(false);
    send(move(490, 'g'));
    await show(false, game(520));
    send(move(700, 'g'));
    expect(dispatched).toHaveLength(2);
    send(move(700, 'other'));
    expect(dispatched).toHaveLength(2);
  });
});

describe('the host', () => {
  const receive = (senderId: string, seat: number, action: TabletopAction) =>
    channel.receive({
      type: 'TABLETOP_SYNC',
      roomId: 'room',
      senderId,
      action: { type: 'INTENT', action, seat },
      timestamp: 0,
    });

  it('lets only the running drag of the same sender go on inside a foreign zone', async () => {
    await show(true);
    receive('a', 0, move(490, 'g'));
    await show(true, game(520));
    receive('a', 0, move(530, 'g'));
    expect(dispatched).toHaveLength(2);
    receive('b', 2, move(700, 'g'));
    expect(dispatched).toHaveLength(2);
    // Its owner takes the piece: the old drag has ended.
    receive('c', 1, { type: 'FLIP_WIDGETS', payload: { ids: ['token'] } });
    expect(dispatched).toHaveLength(3);
    receive('a', 0, move(700, 'g'));
    expect(dispatched).toHaveLength(3);
  });
});
