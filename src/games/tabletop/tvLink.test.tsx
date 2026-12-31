// @vitest-environment happy-dom
/** #2474: a TV opened with the "Show on TV" link reads the table of an encrypted room. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RoomTransport } from '../../modules/room-game';
import { generateRoomKey, getRoomKey, MqttMailboxService } from '../../modules/sync';
import { fakeBroker } from '../../modules/sync/testing/fakeMqttBroker';
import { TabletopEntry } from './TabletopEntry';
import { validateAndSanitizeGame } from './logic/gameValidator';
import type { TabletopSyncEnvelope } from './logic/syncProtocol';
import type { TabletopGameState } from './logic/tabletopReducer';
import { buildScreenRoute } from './logic/tabletopRoute';
import { SealedRoomPeer } from './scripted/logic/sealedRoomPeer';
import { emptySession } from './scripted/logic/session';

vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }), initReactI18next: { type: '3rdParty', init: () => {} } };
});
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('./logic/gameSource', () => ({ resolveTableGame: async () => null }));
vi.mock('./components/editor/TabletopEditor', () => ({
  TabletopEditor: ({ state }: { state: TabletopGameState }) => <p>table: {state.game.name}</p>,
}));
vi.mock('./components/views/TableGameMenu', () => ({ TableGameMenu: () => null }));
vi.mock('./scripted/components/CardTable', () => ({
  CardTable: ({ names }: { names: string[] }) => <p>table: {names.join(', ')}</p>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The host is another device: it has the key itself, nothing of it is in this device's storage.
const KEY = generateRoomKey();
const keyFor = () => KEY;
let root: Root;
let page: HTMLElement;
let stopHost: () => void;

const openTv = (route: string) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[route]}>
        <TabletopEntry />
      </MemoryRouter>,
    ),
  );
const shows = (text: string) =>
  vi.waitFor(
    async () => {
      await act(async () => {});
      expect(page.textContent).toBe(text);
    },
    { timeout: 4000 },
  );

beforeEach(() => {
  fakeBroker.reset();
  fakeBroker.live = true;
  fakeBroker.latencyMs = 1;
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  stopHost();
  fakeBroker.live = false;
  sessionStorage.clear();
});

it('shows the dealt cards of a card game', async () => {
  const mailbox = new MqttMailboxService<unknown>({ topicPrefix: 'lgg/room', keyFor });
  const transport: RoomTransport = {
    publish: (channel, msg) => void mailbox.publish(channel, msg),
    subscribe: (channel, fn) => mailbox.subscribe(channel, fn),
  };
  const host = new SealedRoomPeer({
    transport,
    channel: 'cards-durak_CARDS',
    playerId: 'a',
    isHost: true,
    keyPair: undefined,
    initialState: emptySession('durak'),
    onChange: () => {},
  });
  stopHost = () => {
    host.stop();
    mailbox.disconnect();
  };
  host.start();
  const players = ['Ann', 'Ben'].map((name, i) => ({ id: 'ab'[i], name }));
  host.dispatch({ type: 'START', scriptId: 'durak', players, options: {}, seed: 1 });

  await openTv(buildScreenRoute('CARDS', 'durak', KEY));
  await shows('table: Ann, Ben');
});

it('shows the free Game Table', async () => {
  const mailbox = new MqttMailboxService<TabletopSyncEnvelope>({
    topicPrefix: 'lgg/tabletop',
    keyFor,
  });
  const table = validateAndSanitizeGame({ id: 'own', name: 'Table of the host' });
  mailbox.subscribe('FREE', ({ action }) => {
    if (action.type !== 'REQUEST_SNAPSHOT') return;
    void mailbox.publish('FREE', {
      type: 'TABLETOP_SYNC',
      roomId: 'FREE',
      senderId: 'host',
      action: { type: 'STATE_SNAPSHOT', state: table, seq: 1 },
      timestamp: Date.now(),
    });
  });
  stopHost = () => mailbox.disconnect();

  await openTv(buildScreenRoute('FREE', 'own', KEY));
  await shows('table: Table of the host');
  expect(getRoomKey('FREE')).toBe(KEY);
});
