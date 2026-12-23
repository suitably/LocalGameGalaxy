// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TitleProvider } from '../../context/TitleContext';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { universalPartyManager } from '../../modules/party';
import { HubOpenRoom } from '../hub/HubOpenRoom';
import { useOpenPartyRoom } from './hooks/useOpenPartyRoom';
import { PartyLobby } from './PartyLobby';

vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
/** The two-scan direct connection (ADR-0014 path B) needs WebRTC and a camera. */
const qrHost = vi.hoisted(() => ({ started: false }));
vi.mock('../../modules/party', async (original) => {
  const real = await original<typeof import('../../modules/party')>();
  const acceptScan = () => Promise.resolve('accepted' as const);
  return {
    ...real,
    usePartyQrHost: (...args: Parameters<typeof real.usePartyQrHost>) => {
      const host = real.usePartyQrHost(...args);
      return qrHost.started ? { ...host, started: true, acceptScan } : host;
    },
  };
});
vi.mock('../../components/connection/QRScannerDialog', () => ({
  QRScannerDialog: ({ open }: { open: boolean }) => open && <p>scanner open</p>,
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: unknown) => (o && typeof o === 'object' ? key + JSON.stringify(o) : key),
    i18n: { language: 'en' },
  }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const ROOM = 'MYROOM';
let root: Root;
const seen = { path: '' };

const Path = () => {
  const { pathname, search } = useLocation();
  useEffect(() => void (seen.path = pathname + search));
  return null;
};
const HubRow = () => {
  const room = useOpenPartyRoom();
  return room && <HubOpenRoom room={room} />;
};
const show = (page: React.ReactNode, query = '') => {
  window.history.replaceState(null, '', `/party${query}`);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[`/party${query}`]}>
        <TitleProvider>{page}</TitleProvider>
        <Path />
      </MemoryRouter>,
    ),
  );
};
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  );
const click = (name: string) => act(() => button(name)!.click());
const text = () => document.body.textContent ?? '';
const qrShown = () => document.querySelector('[aria-label="common.qrCode"]') !== null;

/** Somebody else is in the roster, as after their join. */
const joins = (id: string) =>
  act(() => {
    const state = universalPartyManager.getRoomState()!;
    const guest = { ...state.players[0], id, name: id, isHost: false };
    universalPartyManager.publishPartyState({
      ...state,
      players: [...state.players, guest],
      updatedAt: Date.now(),
    });
  });

beforeEach(() => {
  qrHost.started = false;
  storage.set(STORAGE_KEYS.HOST_ROOM_CODE, ROOM);
  storage.set(STORAGE_KEYS.PARTY_PLAYER_NAME, 'Penguin 22');
  storage.remove(STORAGE_KEYS.PARTY_NAME_ASKED);
  const box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  universalPartyManager.leaveParty(ROOM);
  universalPartyManager.leaveParty('OTHER1');
  document.body.innerHTML = '';
  localStorage.clear();
  sessionStorage.clear();
});

describe('party lobby of the host (#1283)', () => {
  it('shows the code while alone and folds it to one row once someone joined', () => {
    show(<PartyLobby />);
    expect(qrShown()).toBe(true);
    joins('ben');
    expect(qrShown()).toBe(false);
    click('party.invite');
    expect(qrShown()).toBe(true);
    joins('cleo');
    expect(qrShown()).toBe(true); // opened by hand: stays until closed by hand
  });

  it('keeps the answer scanner open when somebody else joins meanwhile', () => {
    qrHost.started = true;
    show(<PartyLobby />);
    click('party.direct.scanGuest');
    expect(text()).toContain('scanner open');
    joins('ben');
    expect(text()).toContain('scanner open');
  });

  it('keeps settings folded and does not ask the host for a name', () => {
    show(<PartyLobby />);
    expect(text()).not.toContain('party.stammtisch.title');
    expect(text()).not.toContain('party.backendUrlLabel');
    expect(text()).not.toContain('party.enterName');
    click('party.roomOptions');
    expect(text()).toContain('party.stammtisch.title');
    expect(text()).toContain('party.backendUrlLabel');
    expect(text()).toContain('party.watchOnly');
  });

  it('starts the chosen game only with enough players', () => {
    show(<PartyLobby />, '?launch=garticphone');
    expect(button('party.pending_game_start')!.disabled).toBe(true);
    expect(text()).toContain('lobby.minPlayers{"min":2}');
    joins('ben');
    expect(button('party.pending_game_start')!.disabled).toBe(false);
    click('party.pending_game_start');
    expect(universalPartyManager.getRoomState()).toMatchObject({ activeGame: 'garticphone' });
  });

  it('keeps a game picked too early as the chosen one', () => {
    show(<PartyLobby />);
    click('party.chooseAndStart');
    const card = [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((b) =>
      b.textContent?.includes('games.werewolf.title'),
    );
    act(() => card!.click());
    expect(universalPartyManager.getRoomState()?.status).toBe('lobby');
    expect(button('party.pending_game_start')!.disabled).toBe(true);
    expect(text()).toContain('lobby.minPlayers{"min":4}');
  });
});

describe('party lobby of a guest (#1283)', () => {
  it('says first that the host is choosing, without start action or open code', () => {
    show(<PartyLobby />, '?room=OTHER1');
    expect(document.querySelector('[role="status"]')?.textContent).toContain(
      'party.guestWaitingPrompt',
    );
    expect(button('party.chooseAndStart')).toBeUndefined();
    expect(qrShown()).toBe(false);
  });

  it('asks once for a name while it is a generated one; skipping keeps it', () => {
    show(<PartyLobby />, '?room=OTHER1');
    expect(document.querySelector('input')?.value).toBe('Penguin 22');
    click('common.skip');
    expect(text()).not.toContain('party.enterName');
    act(() => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement('div')));
    show(<PartyLobby />, '?room=OTHER1');
    expect(text()).not.toContain('party.enterName');
    expect(storage.get(STORAGE_KEYS.PARTY_PLAYER_NAME)).toBe('Penguin 22');
  });

  it('does not ask who already has a name', () => {
    storage.set(STORAGE_KEYS.PARTY_PLAYER_NAME, 'Alex');
    show(<PartyLobby />, '?room=OTHER1');
    expect(text()).not.toContain('party.enterName');
  });
});

describe('the open room on the hub (#1283)', () => {
  it('shows nothing without a room, and leads back into an open one', () => {
    show(<HubRow />);
    expect(text()).toBe('');
    act(() => void universalPartyManager.createParty('Anna', ROOM));
    expect(text()).toContain(ROOM);
    expect(text()).toContain('hub.openRoom.players{"count":1}');
    joins('ben');
    expect(text()).toContain('hub.openRoom.players{"count":2}');
    click('party.backToLobby');
    expect(seen.path).toBe(`/party?room=${ROOM}`);
  });

  it('is gone once the host took this device out of the room', () => {
    show(<HubRow />);
    act(() => void universalPartyManager.createParty('Anna', ROOM));
    joins('ben');
    expect(text()).toContain(ROOM);
    act(() => {
      const state = universalPartyManager.getRoomState()!;
      const players = state.players.filter((p) => p.id === 'ben');
      universalPartyManager.publishPartyState({ ...state, players, updatedAt: Date.now() });
    });
    expect(text()).toBe('');
  });
});
