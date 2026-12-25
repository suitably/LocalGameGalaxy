// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { universalPartyManager } from '../../modules/party';
import { HubOpenRoom } from '../hub/HubOpenRoom';
import { useOpenPartyRoom } from './hooks/useOpenPartyRoom';
import { PartyLobby } from './PartyLobby';
import {
  button,
  click,
  closePage,
  INVITED,
  joins,
  openPage,
  endDevice,
  ROOM,
  seen,
  show,
  startDevice,
  text,
} from './testing/lobbyPage';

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

const HubRow = () => {
  const room = useOpenPartyRoom();
  return room && <HubOpenRoom room={room} />;
};
const qrShown = () => document.querySelector('[aria-label="common.qrCode"]') !== null;

beforeEach(() => {
  qrHost.started = false;
  startDevice();
});
afterEach(() => {
  endDevice();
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

  it('asks before another game replaces the running one (#1581)', () => {
    show(<PartyLobby />);
    joins('ben');
    act(() => void universalPartyManager.launchGame(ROOM, 'knister'));
    const pickGartic = () => {
      click('party.chooseAndStart');
      const card = [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((b) =>
        b.textContent?.includes('games.garticphone.title'),
      );
      act(() => card!.click());
    };
    pickGartic();
    expect(text()).toContain('party.confirmEndGameNames');
    expect(universalPartyManager.getRoomState()?.activeGame).toBe('knister');
    click('common.cancel');
    expect(universalPartyManager.getRoomState()?.activeGame).toBe('knister');
    pickGartic();
    click('party.endGameBtn');
    expect(universalPartyManager.getRoomState()?.activeGame).toBe('garticphone');
  });

  it('asks before the chosen game replaces the running one (#1581)', () => {
    show(<PartyLobby />, '?launch=garticphone');
    joins('ben');
    act(() => void universalPartyManager.launchGame(ROOM, 'knister'));
    click('party.pending_game_start');
    expect(universalPartyManager.getRoomState()?.activeGame).toBe('knister');
    click('party.endGameBtn');
    expect(universalPartyManager.getRoomState()?.activeGame).toBe('garticphone');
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
    show(<PartyLobby />, INVITED);
    expect(document.querySelector('[role="status"]')?.textContent).toContain(
      'party.guestWaitingPrompt',
    );
    expect(button('party.chooseAndStart')).toBeUndefined();
    expect(qrShown()).toBe(false);
  });

  it('asks once for a name while it is a generated one; skipping keeps it', () => {
    show(<PartyLobby />, INVITED);
    expect(document.querySelector('input')?.value).toBe('Penguin 22');
    click('common.skip');
    expect(text()).not.toContain('party.enterName');
    closePage();
    openPage();
    show(<PartyLobby />, INVITED);
    expect(text()).not.toContain('party.enterName');
    expect(storage.get(STORAGE_KEYS.PARTY_PLAYER_NAME)).toBe('Penguin 22');
  });

  it('does not ask who already has a name', () => {
    storage.set(STORAGE_KEYS.PARTY_PLAYER_NAME, 'Alex');
    show(<PartyLobby />, INVITED);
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
