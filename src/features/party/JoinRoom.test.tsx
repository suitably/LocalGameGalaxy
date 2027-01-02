// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { universalPartyManager } from '../../modules/party';
import { getRoomKey } from '../../modules/sync/roomKeys';
import { PartyPage } from './PartyPage';
import {
  button,
  click,
  dialogField,
  INVITED,
  joins,
  endDevice,
  ROOM,
  ROOM_KEY,
  seen,
  show,
  startDevice,
  text,
  type,
} from './testing/lobbyPage';

vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
const camera = vi.hoisted(() => ({ sees: (_text: string): void => undefined }));
vi.mock('../../components/connection/QRScannerDialog', () => ({
  QRScannerDialog: ({ onScan }: { onScan: (text: string) => void }) => {
    camera.sees = onScan;
    return null;
  },
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: unknown) => (o && typeof o === 'object' ? key + JSON.stringify(o) : key),
    i18n: { language: 'en' },
  }),
}));

beforeEach(startDevice);
afterEach(() => {
  endDevice();
  localStorage.clear();
  sessionStorage.clear();
});

describe("joining a friend's room (#1284)", () => {
  const link = `https://games.example/party${INVITED}`;
  const roomOpened = () => universalPartyManager.getRoomState()?.roomId;

  it('offers no field that renames the own room, and joining only while alone', () => {
    show(<PartyPage />);
    expect(button('party.editRoomCode')).toBeUndefined();
    expect(button('party.join.title')).toBeDefined();
    joins('ben');
    expect(button('party.join.title')).toBeUndefined();
  });

  it('answers a typed code at once and stays in the own room', () => {
    show(<PartyPage />);
    click('party.join.title');
    type('OTHER1');
    expect(text()).toContain('party.join.code');
    click('party.join.submit');
    expect(text()).toContain('party.join.code');
    expect(roomOpened()).toBe(ROOM);
  });

  it('keeps the open dialog when somebody joins meanwhile', () => {
    show(<PartyPage />);
    click('party.join.title');
    joins('ben');
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('opens the room of a pasted link as a guest, with its key', () => {
    show(<PartyPage />);
    click('party.join.title');
    type(`Come and play: ${link}`);
    click('party.join.submit');
    expect(seen.path).toBe('/party');
    expect(seen.hash).toBe(INVITED);
  });

  it('opens the room of a scanned code and says what another code is', () => {
    show(<PartyPage />);
    click('party.join.title');
    click('party.join.scan');
    act(() => camera.sees('https://example.org/menu'));
    expect(text()).toContain('party.join.other');
    act(() => camera.sees(link));
    expect(seen.hash).toBe(INVITED);
  });

  it('shows the lobby of the new room without a reload', () => {
    show(<PartyPage />, '', 'browser');
    click('party.join.title');
    type(link);
    click('party.join.submit');
    expect(roomOpened()).toBe('OTHER1');
    expect(universalPartyManager.isHost('OTHER1')).toBe(false);
    expect(getRoomKey('OTHER1')).toBe(ROOM_KEY);
    expect(text()).toContain('party.guestStatus.looking');
  });

  it("is a guest in a friend's room whose code this device once typed as its own", () => {
    show(<PartyPage />, '', 'browser');
    expect(universalPartyManager.isHost(ROOM)).toBe(true);
    click('party.join.title');
    type(link.replace('OTHER1', ROOM));
    click('party.join.submit');
    expect(roomOpened()).toBe(ROOM);
    expect(getRoomKey(ROOM)).toBe(ROOM_KEY);
    expect(universalPartyManager.isHost(ROOM)).toBe(false);
    expect(text()).toContain('party.guestStatus.looking');
    expect(universalPartyManager.getSavedHostRoomCode()).not.toBe(ROOM);
  });

  it('stays the host when the link is the one of the own room', () => {
    show(<PartyPage />, '', 'browser');
    const own = getRoomKey(ROOM)!;
    click('party.join.title');
    type(link.replace('OTHER1', ROOM).replace(ROOM_KEY, own));
    click('party.join.submit');
    expect(universalPartyManager.isHost(ROOM)).toBe(true);
    expect(universalPartyManager.getSavedHostRoomCode()).toBe(ROOM);
  });

  it('says at once that a room opened by its code alone stays closed', () => {
    show(<PartyPage />, '?room=OTHER1');
    expect(text()).toContain('party.encrypted_room_hint');
    expect(text()).not.toContain('party.guestStatus.looking');
    expect(button('party.invite')).toBeUndefined();
    expect(button('party.join.title')).toBeDefined();
  });
});

describe('name dialog', () => {
  it('Enter saves without pressing the button that gets the focus back (#1284)', () => {
    show(<PartyPage />);
    click('party.editNameTooltip');
    type('Alex');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    act(() => void dialogField().dispatchEvent(enter));
    expect(storage.get(STORAGE_KEYS.PARTY_PLAYER_NAME)).toBe('Alex');
    expect(enter.defaultPrevented).toBe(true); // else the browser turns the key into a click
  });
});
