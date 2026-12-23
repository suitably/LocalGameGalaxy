// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { hostedRoomOf, openRoomForGame, universalPartyManager } from '../../../modules/party';
import { WebRTCProvider } from './WebRTCContext';

vi.mock(
  'mqtt',
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
const managers: { partyId: string; former: string[]; stopped: boolean }[] = [];
vi.mock('./WebRTCMicManager', () => ({
  WebRTCMicManager: class {
    entry = { partyId: '', former: [] as string[], stopped: false };
    constructor(partyId: string) {
      this.entry.partyId = partyId;
      managers.push(this.entry);
    }
    start(former: string[]) {
      this.entry.former = former;
      return Promise.resolve();
    }
    stop() {
      this.entry.stopped = true;
    }
    on() {}
    off() {}
    broadcast() {}
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const seen = {} as { navigate: NavigateFunction };
const Nav = () => {
  const navigate = useNavigate();
  useEffect(() => void (seen.navigate = navigate));
  return null;
};

const settle = () => act(() => void vi.advanceTimersByTime(600));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}')));
  managers.length = 0;
  storage.set(STORAGE_KEYS.HOST_ROOM_CODE, 'MYROOM');
});
afterEach(() => {
  const room = universalPartyManager.getRoomId();
  if (room) universalPartyManager.leaveParty(room);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = (route: string) => {
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[route]}>
        <Nav />
        <WebRTCProvider>x</WebRTCProvider>
      </MemoryRouter>,
    ),
  );
  settle();
  return root;
};

describe('Melodiq host: one code (#1268)', () => {
  it('opening the room, and Melodiq again from the hub, keeps the connected phones', () => {
    const root = open('/games/melodiq');
    expect(managers).toEqual([{ partyId: 'MYROOM', former: [], stopped: false }]);

    expect(openRoomForGame('melodiq')).toBe('MYROOM');
    act(() => void seen.navigate('/games/melodiq?room=MYROOM', { replace: true }));
    settle();
    act(() => void seen.navigate('/games/melodiq')); // the hub's tile
    settle();
    expect(managers).toEqual([{ partyId: 'MYROOM', former: [], stopped: false }]);
    act(() => root.unmount());
  });

  it('in a room with another code the phones of the own code are sent there', () => {
    storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, 'OLD123');
    const root = open('/games/melodiq');
    expect(managers.at(-1)).toMatchObject({ partyId: 'MYROOM', former: ['OLD123'] });
    act(() => void seen.navigate('/games/melodiq?room=TAKEN1', { replace: true }));
    settle();
    expect(managers.at(-1)).toMatchObject({ partyId: 'TAKEN1', former: ['MYROOM', 'OLD123'] });
    act(() => root.unmount());
    storage.remove(STORAGE_KEYS.MELODIQ_PARTY_ID);
  });

  it('asks no party service before the room is opened', () => {
    const subscribe = vi.spyOn(universalPartyManager, 'subscribeToParty');
    const root = open('/games/melodiq');
    expect(subscribe).not.toHaveBeenCalled();
    expect(hostedRoomOf('melodiq')).toBeNull();
    act(() => root.unmount());
  });

  it('does not serve the own code while another device hosts that room', () => {
    openRoomForGame('melodiq');
    const mine = universalPartyManager.getRoomState()!;
    vi.spyOn(universalPartyManager, 'getRoomState').mockReturnValue({ ...mine, hostId: 'other' });
    const root = open('/games/melodiq');
    expect(managers).toEqual([]);
    act(() => root.unmount());
    vi.restoreAllMocks();
  });
});
