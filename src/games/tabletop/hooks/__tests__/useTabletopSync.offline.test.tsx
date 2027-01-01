// @vitest-environment happy-dom
/** The free table after an outage: own messages were dropped (#1304), others' missed (#1330). */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decompressText } from '../../../../modules/sync/mailboxEnvelope';
import { setRoomKey } from '../../../../modules/sync/roomKeys';
import { fakeBroker } from '../../../../modules/sync/testing/fakeMqttBroker';
import { readEnvelope, TEST_KEY } from '../../../../modules/sync/testing/readableCrypto';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import type { TabletopSyncAction, TabletopSyncEnvelope } from '../../logic/syncProtocol';
import { useTabletopSync } from '../useTabletopSync';

vi.mock(
  'mqtt',
  async () => (await import('../../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
vi.mock('../../../../modules/sync/roomCrypto', async (original) =>
  (await import('../../../../modules/sync/testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('../../../../modules/party', () => ({
  universalPartyManager: { getMyPlayerId: () => 'me', getRoomState: () => null },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let sync: ReturnType<typeof useTabletopSync>;
let root: Root;
const dispatch = vi.fn();
const tables = new Map<string, ReturnType<typeof validateAndSanitizeGame>>();
const table = (name: string) => {
  if (!tables.has(name)) tables.set(name, validateAndSanitizeGame({ id: 'table', name }));
  return tables.get(name)!;
};

function Device({ roomId, isHost, name }: { roomId: string; isHost: boolean; name: string }) {
  const result = useTabletopSync({ roomId, isHost, game: table(name), dispatch });
  useEffect(() => {
    sync = result;
  });
  return null;
}
const show = (roomId: string, isHost: boolean, name = 'start') => {
  setRoomKey(roomId, TEST_KEY, 'session');
  return act(async () => root.render(<Device {...{ roomId, isHost, name }} />));
};

const sent = (roomId: string): TabletopSyncAction[] =>
  fakeBroker.on(`lgg/tabletop/${roomId}`).map(({ payload }) => {
    const json = decompressText(readEnvelope(payload));
    return (JSON.parse(json) as { payload: TabletopSyncEnvelope }).payload.action;
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useTabletopSync without internet (#1304)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fakeBroker.reset();
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('sends the whole table when changes were dropped during the outage', async () => {
    await show('host-room', true);
    fakeBroker.setOnline(false);
    for (const name of ['one', 'two', 'three']) await show('host-room', true, name);
    await wait(60_000);
    act(() => fakeBroker.setOnline(true));
    await wait(0);
    expect(sent('host-room')).toMatchObject([
      { type: 'STATE_SNAPSHOT', state: { name: 'three' }, seq: 3 },
    ]);
  });

  it('asks the host for its table when own moves were dropped', async () => {
    await show('guest-room', false);
    fakeBroker.setOnline(false);
    await wait(60_000);
    act(() => fakeBroker.setOnline(true));
    await wait(0);
    fakeBroker.reset();
    fakeBroker.setOnline(false);
    act(() => sync.syncedDispatch({ type: 'RESET_TIMER', payload: { timerId: 'timer' } }));
    await wait(60_000);
    act(() => fakeBroker.setOnline(true));
    await wait(0);
    expect(sent('guest-room')).toMatchObject([{ type: 'REQUEST_SNAPSHOT' }]);
  });
});

describe('useTabletopSync of a guest that missed a move (#1330)', () => {
  const roots: Root[] = [];
  const loaded: string[] = [];
  const guestDispatch: typeof dispatch = vi.fn((action) => {
    if (action.type === 'LOAD_GAME') loaded.push(action.payload.name);
  });

  function Phone({ roomId, isHost, name }: { roomId: string; isHost: boolean; name: string }) {
    const apply = isHost ? dispatch : guestDispatch;
    useTabletopSync({ roomId, isHost, game: table(name), dispatch: apply });
    return null;
  }
  const open = async (roomId: string, isHost: boolean) => {
    setRoomKey(roomId, TEST_KEY, 'session');
    const phone = createRoot(document.createElement('div'));
    roots.push(phone);
    const render = (name: string) =>
      act(async () => phone.render(<Phone {...{ roomId, isHost, name }} />));
    await render('start');
    await pause();
    return { render, internet: fakeBroker.clients.at(-1)! };
  };
  // Real time: the host's key pair is made outside the timers.
  const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  const requests = (roomId: string) =>
    sent(roomId).filter(({ type }) => type === 'REQUEST_SNAPSHOT').length;

  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', undefined);
    fakeBroker.reset();
    fakeBroker.clients = [];
    fakeBroker.live = true;
    fakeBroker.latencyMs = 0;
    loaded.length = 0;
  });
  afterEach(() => {
    act(() => roots.splice(0).forEach((phone) => phone.unmount()));
    fakeBroker.live = false;
    vi.unstubAllGlobals();
  });

  it('shows the table of the host without another move, and asks once', async () => {
    const host = await open('missed-room', true);
    const guest = await open('missed-room', false);
    expect(loaded).toEqual(['start']);
    act(() => guest.internet.setOnline(false));
    await host.render('moved');
    await pause();
    act(() => guest.internet.setOnline(true));
    await pause();
    expect(loaded).toEqual(['start', 'moved']);
    expect(requests('missed-room')).toBe(2);
  });

  it('shows it also when the host is back after the guest', async () => {
    const host = await open('late-host-room', true);
    const guest = await open('late-host-room', false);
    act(() => guest.internet.setOnline(false));
    await host.render('moved');
    await pause();
    act(() => host.internet.setOnline(false));
    act(() => guest.internet.setOnline(true));
    await pause();
    expect(loaded).toEqual(['start']);
    act(() => host.internet.setOnline(true));
    await pause();
    expect(loaded.at(-1)).toBe('moved');
  });
});
