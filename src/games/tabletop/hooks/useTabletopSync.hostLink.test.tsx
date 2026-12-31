// @vitest-environment happy-dom
/** #2162: a host page whose connection to its listener is back sends the table its guests missed. */
import { act, useEffect, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ListenerHostLink, type SocketLike } from '../../../lib/webrtc/directLink/listenerHostLink';
import { addRoomStarHost } from '../../../modules/room-game';
import type { TabletopSyncEnvelope } from '../logic/syncProtocol';
import type { TabletopGameDefinition, TabletopWidget } from '../logic/types';
import { tabletopReducer, type TabletopAction } from '../logic/tabletopReducer';
import { useTabletopSync } from './useTabletopSync';

/** A room without internet: nothing reaches a broker. */
vi.mock('../../../modules/sync', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MqttMailboxService: class {
    publish = () => Promise.resolve(false);
    subscribe = () => () => {};
    onBack = () => () => {};
  },
}));
vi.mock('../../../modules/party', () => ({
  universalPartyManager: { getRoomState: () => null, getMyPlayerId: () => 'host' },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ROOM = 'HOSTLINK';
const START = {
  id: 'g',
  table: { width: 100, height: 100 },
  widgets: { a: { id: 'a', type: 'token', x: 0, y: 0 } as unknown as TabletopWidget },
} as unknown as TabletopGameDefinition;

/**
 * The room listener with one guest, Anna, whose own link stays open all the time. She follows the
 * host as a phone does: a snapshot replaces her table, a delta counts only without a gap.
 */
function listenerWithAnna() {
  const anna = { x: -1, seq: -1, snapshots: 0 };
  const hear = ({ action }: TabletopSyncEnvelope) => {
    if (action.type === 'STATE_SNAPSHOT') {
      anna.snapshots += 1;
      anna.x = action.state.widgets.a.x;
      anna.seq = action.seq;
    } else if (action.type === 'STATE_DELTA' && action.seq === anna.seq + 1) {
      anna.x = action.delta.widgets?.a?.x ?? anna.x;
      anna.seq = action.seq;
    }
  };
  let emit: (type: string, data?: unknown) => void = () => {};
  const createSocket = (): SocketLike => {
    const listeners: [string, (event: Event) => void][] = [];
    let isOpen = true;
    const own = (type: string, data?: unknown) => {
      if (type === 'close') isOpen = false;
      const event = { type, data: JSON.stringify(data) } as unknown as Event;
      for (const [name, fn] of listeners) if (name === type) fn(event);
    };
    emit = own;
    setTimeout(() => {
      own('open');
      own('message', { t: 'roster', ids: ['anna'] });
    }, 0);
    return {
      send: (text) => {
        const frame = JSON.parse(text) as { t: string; data: string };
        if (!isOpen || frame.t !== 'send') return;
        const envelope = JSON.parse(frame.data) as { type: string; msg: TabletopSyncEnvelope };
        if (envelope.type === 'room') hear(envelope.msg);
      },
      close: () => {},
      addEventListener: (type, fn) => void listeners.push([type, fn]),
    };
  };
  return { anna, createSocket, loseHost: () => emit('close') };
}

let dispatchAsHost: (action: TabletopAction) => void;
function HostPage() {
  const [{ game }, dispatch] = useReducer(tabletopReducer, { game: START, flyingCards: [] });
  const { syncedDispatch } = useTabletopSync({ roomId: ROOM, isHost: true, game, dispatch });
  useEffect(() => {
    dispatchAsHost = syncedDispatch;
  }, [syncedDispatch]);
  return null;
}
const move = (x: number) =>
  act(async () => dispatchAsHost({ type: 'MOVE_WIDGET', payload: { id: 'a', x, y: 0 } }));
const settle = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));

const RETRY_MS = 60;
let root: Root;
let stopHosting: () => void;
let listener: ReturnType<typeof listenerWithAnna>;

beforeEach(async () => {
  listener = listenerWithAnna();
  const link = new ListenerHostLink({
    controlUrl: 'ws://127.0.0.1:1/host',
    admit: () => null,
    createSocket: listener.createSocket,
    retryMs: [RETRY_MS],
  });
  const leaveStar = addRoomStarHost(ROOM, 'host', link);
  stopHosting = () => {
    leaveStar();
    link.dispose();
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<HostPage />));
  link.start();
  await settle();
});
afterEach(async () => {
  await act(async () => root.unmount());
  stopHosting();
});

describe('a host page on its room listener', () => {
  it('sends one snapshot when its connection is back, without another move', async () => {
    const { anna, loseHost } = listener;
    // Connecting for the first time is no outage: a guest that joins asks for its table itself.
    expect(anna.snapshots).toBe(0);
    Object.assign(anna, { x: 0, seq: 0 });
    await move(5);
    await settle();
    expect(anna.x).toBe(5);

    loseHost();
    await move(42);
    await settle();
    expect(anna.x).toBe(5);

    await settle(RETRY_MS * 2);
    expect(anna).toMatchObject({ x: 42, snapshots: 1 });

    // The numbering goes on from there.
    await move(50);
    await settle();
    expect(anna).toMatchObject({ x: 50, snapshots: 1 });
  });

  it('sends one snapshot per outage', async () => {
    const { anna, loseHost } = listener;
    for (const outage of [1, 2]) {
      loseHost();
      await settle(RETRY_MS * 2);
      expect(anna.snapshots).toBe(outage);
    }
  });
});
