// @vitest-environment happy-dom
/** #1304: the free table after an outage in which its messages were dropped. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decompressText } from '../../../../modules/sync/mailboxEnvelope';
import { fakeBroker } from '../../../../modules/sync/testing/fakeMqttBroker';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import type { TabletopSyncAction, TabletopSyncEnvelope } from '../../logic/syncProtocol';
import { useTabletopSync } from '../useTabletopSync';

vi.mock(
  'mqtt',
  async () => (await import('../../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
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
const show = (roomId: string, isHost: boolean, name = 'start') =>
  act(async () => root.render(<Device {...{ roomId, isHost, name }} />));

const sent = (roomId: string): TabletopSyncAction[] =>
  fakeBroker.on(`lgg/tabletop/${roomId}`).map(({ payload }) => {
    const json = decompressText(payload);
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
