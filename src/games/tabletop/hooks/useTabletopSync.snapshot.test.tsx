// @vitest-environment happy-dom
/** #1762: a snapshot carries the table and the sequence number of the same moment. */
import { act } from 'react';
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
const seal = vi.hoisted(() => ({ release: [] as (() => void)[] }));
vi.mock('../../../modules/sync', () => ({
  MqttMailboxService: class {
    onMissed = () => () => {};
    onBack = () => () => {};
  },
  useMultiChannelSync: (o: { onMessage: (e: TabletopSyncEnvelope) => void }) => {
    channel.receive = o.onMessage;
    return { publish: channel.publish };
  },
}));
vi.mock('../../../modules/party', () => ({
  universalPartyManager: { getRoomState: () => null, getMyPlayerId: () => 'p' },
}));
vi.mock('../../../modules/room-game', () => ({
  createStarAwareMailbox: () => ({}),
}));
vi.mock('../logic/privateHandChannel', () => ({
  PrivateHandChannel: class {
    forgetSeatKeys() {}
    async registerSeat() {}
    /** Sealing takes until the test releases it. */
    async outgoingSnapshot(state: unknown) {
      await new Promise<void>((resolve) => seal.release.push(resolve));
      return { state, sealed: {} };
    }
    async outgoingDelta(delta: unknown) {
      return { delta, sealed: {} };
    }
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const tableWith = (x: number): TabletopGameDefinition =>
  ({
    id: 'g',
    table: { width: 100, height: 100 },
    widgets: { a: { id: 'a', type: 'token', x, y: 0 } as unknown as TabletopWidget },
  }) as unknown as TabletopGameDefinition;

function Host({ game }: { game: TabletopGameDefinition }) {
  const dispatch: React.Dispatch<TabletopAction> = () => {};
  useTabletopSync({ roomId: 'room', isHost: true, game, dispatch });
  return null;
}

let root: Root;
let sent: TabletopSyncAction[];
beforeEach(() => {
  sent = [];
  seal.release = [];
  channel.publish = (e) => sent.push(e.action);
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

describe('host snapshot', () => {
  it('a move while the snapshot is sealed still reaches the followers as the next delta', async () => {
    await act(async () => root.render(<Host game={tableWith(0)} />));
    await act(async () =>
      channel.receive({
        type: 'TABLETOP_SYNC',
        roomId: 'room',
        senderId: 'phone',
        action: { type: 'REQUEST_SNAPSHOT' },
        timestamp: 0,
      }),
    );
    expect(seal.release).toHaveLength(1);
    await act(async () => root.render(<Host game={tableWith(42)} />));
    await act(async () => seal.release[0]());

    const [snapshot, delta] = sent;
    expect(snapshot).toMatchObject({ type: 'STATE_SNAPSHOT', state: tableWith(0), seq: 0 });
    // One above the snapshot, so `classifyDelta` applies it instead of taking it for a duplicate.
    expect(delta).toMatchObject({
      type: 'STATE_DELTA',
      seq: 1,
      delta: { widgets: { a: { x: 42 } } },
    });
  });
});
