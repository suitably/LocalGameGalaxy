// @vitest-environment happy-dom
/** #2121: a phone whose direct link opens again asks for the table it missed. */
import { act, useEffect, useReducer } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setRoomStar } from '../../../modules/room-game';
import type { TabletopSyncAction, TabletopSyncEnvelope } from '../logic/syncProtocol';
import type { TabletopGameDefinition, TabletopWidget } from '../logic/types';
import { tabletopReducer } from '../logic/tabletopReducer';
import { useTabletopSync } from './useTabletopSync';

const brokers = vi.hoisted(() => ({ back: new Set<() => void>() }));
/** A room without internet: nothing reaches a broker. */
vi.mock('../../../modules/sync', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MqttMailboxService: class {
    publish = () => Promise.resolve(false);
    subscribe = () => () => {};
    onBack = (listener: () => void) => {
      brokers.back.add(listener);
      return () => brokers.back.delete(listener);
    };
  },
}));
vi.mock('../../../modules/party', () => ({
  universalPartyManager: { getRoomState: () => null, getMyPlayerId: () => 'p' },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ROOM = 'DIRECT';
const tableWith = (x: number): TabletopGameDefinition =>
  ({
    id: 'g',
    table: { width: 100, height: 100 },
    widgets: { a: { id: 'a', type: 'token', x, y: 0 } as unknown as TabletopWidget },
  }) as unknown as TabletopGameDefinition;

/** The host at the other end of the phone's direct link; it answers requests with its table. */
function directHost() {
  const listeners = new Set<(data: unknown) => void>();
  const changes = new Set<() => void>();
  const host = { table: tableWith(0), seq: 0, isOpen: true, asked: 0 };
  const send = (action: TabletopSyncAction) => {
    if (!host.isOpen) return;
    const msg = { type: 'TABLETOP_SYNC', roomId: ROOM, senderId: 'host', action, timestamp: 0 };
    listeners.forEach((fn) => fn({ type: 'room', channel: ROOM, msg }));
  };
  const link = {
    send: (data: unknown) => {
      const { action } = (data as { msg: TabletopSyncEnvelope }).msg;
      if (!host.isOpen || action.type !== 'REQUEST_SNAPSHOT') return;
      host.asked += 1;
      const { table: state, seq } = host;
      queueMicrotask(() => send({ type: 'STATE_SNAPSHOT', state, seq }));
    },
    onMessage: (fn: (data: unknown) => void) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
  return {
    host,
    move(x: number) {
      host.table = tableWith(x);
      host.seq += 1;
      send({ type: 'STATE_DELTA', delta: { widgets: host.table.widgets }, seq: host.seq });
    },
    setOpen(isOpen: boolean) {
      host.isOpen = isOpen;
      changes.forEach((fn) => fn());
    },
    name: () =>
      setRoomStar(ROOM, {
        role: 'guest',
        link,
        selfId: 'p',
        isOpen: () => host.isOpen,
        onOpenChange: (fn) => {
          changes.add(fn);
          return () => void changes.delete(fn);
        },
      }),
  };
}

let shown: TabletopGameDefinition;
function Phone({ ready = true }: { ready?: boolean }) {
  const [{ game }, dispatch] = useReducer(tabletopReducer, {
    game: tableWith(-1),
    flyingCards: [],
  });
  useTabletopSync({ roomId: ROOM, isHost: false, game, dispatch, ready });
  useEffect(() => {
    shown = game;
  }, [game]);
  return null;
}
const shownX = () => shown.widgets.a.x;

let root: Root;
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
beforeEach(() => {
  root = createRoot(document.createElement('div'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  setRoomStar(ROOM, null);
});

describe('a phone on the direct link', () => {
  it('shows what it missed as soon as the link opens again, and asks once', async () => {
    const { host, move, setOpen, name } = directHost();
    name();
    await act(async () => root.render(<Phone />));
    await settle();
    expect(shownX()).toBe(0);
    expect(host.asked).toBe(1);

    await act(async () => move(5));
    await settle();
    expect(shownX()).toBe(5);

    await act(async () => setOpen(false));
    await act(async () => move(42));
    await settle();
    expect(shownX()).toBe(5);

    await act(async () => setOpen(true));
    await settle();
    expect(shownX()).toBe(42);
    expect(host.asked).toBe(2);
  });

  it('asks when the link opens only after the table did: the first request reached nobody', async () => {
    const { host, setOpen, name } = directHost();
    host.isOpen = false;
    name();
    await act(async () => root.render(<Phone />));
    await settle();
    expect(shownX()).toBe(-1);
    await act(async () => setOpen(true));
    await settle();
    expect(shownX()).toBe(0);
    expect(host.asked).toBe(1);
  });

  it('waits for its own game to load before it asks (#667)', async () => {
    const { host, setOpen, name } = directHost();
    host.isOpen = false;
    name();
    await act(async () => root.render(<Phone ready={false} />));
    await act(async () => setOpen(true));
    await settle();
    expect(host.asked).toBe(0);
    await act(async () => root.render(<Phone />));
    await settle();
    expect(host.asked).toBe(1);
  });

  it('does not ask when a broker is back while the link is open: it missed nothing', async () => {
    const { host, name } = directHost();
    name();
    await act(async () => root.render(<Phone />));
    await settle();
    await act(async () => brokers.back.forEach((fn) => fn()));
    await settle();
    expect(host.asked).toBe(1);
  });
});
