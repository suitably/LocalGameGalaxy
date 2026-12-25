// @vitest-environment happy-dom
/** The running session hears phone commands, also under StrictMode (`npm run dev`, #1275). */
import { act, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import type { WebRTCMicManager } from '../../audio/WebRTCMicManager';
import type { PlayerRuntime } from './PlayerRuntime';
import { usePeerSessionMessages } from './usePeerSessionMessages';

type Listener = (peerId: string, data: unknown) => void;

/** The part of the WebRTC manager a host transport uses, with one connected phone. */
function createFakeManager() {
  const listeners = new Set<Listener>();
  return {
    listeners,
    on: (_event: 'message', listener: Listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getConnectedPeers: () => [{ peerId: 'peer-1', deviceId: 'phone-1' }],
    sendToPeer: () => true,
    broadcast: () => true,
    /** The phone sends one remote command. */
    command(command: string, value?: unknown) {
      const msg = { type: 'remote.command', from: 'phone-1', command, value };
      for (const listener of [...listeners]) {
        listener('peer-1', { type: 'room', channel: 'melodiq_ROOM_live', msg });
      }
    },
  };
}
type FakeManager = ReturnType<typeof createFakeManager>;

const rtc = vi.hoisted(() => ({ manager: null as unknown, partyId: 'ROOM' }));
vi.mock('../../audio/webRTCContextCore', () => ({ useWebRTC: () => rtc }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const onExit = vi.fn();
const switchTrack = vi.fn();
const audio = { currentTime: 0 };
let player: PlayerRuntime;
let root: Root;

const Session = () => {
  usePeerSessionMessages({
    manager: rtc.manager as WebRTCMicManager | null,
    playersRef: { current: [player] },
    setPlayers: () => {},
    switchTrack,
    onExit,
    audioRef: { current: audio as HTMLAudioElement },
    videoRef: { current: null },
    startSec: 7,
  });
  return null;
};

const plain = (page: ReactNode) => page;
const strict = (page: ReactNode) => <StrictMode>{page}</StrictMode>;
const show = (manager: FakeManager | null, wrap: (page: ReactNode) => ReactNode = strict) => {
  rtc.manager = manager;
  act(() => root.render(wrap(<Session />)));
};

beforeEach(() => {
  storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, { 'phone-1': 'admin' });
  audio.currentTime = 42;
  player = {
    config: { id: 'phone-1', deviceId: 'phone-1', isRemote: true, latency: 0 },
  } as unknown as PlayerRuntime;
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.clearAllMocks();
  storage.remove(STORAGE_KEYS.MELODIQ_CLIENT_ROLES);
});

it.each([
  ['a plain mount', plain],
  ['StrictMode', strict],
])('carries out every phone command once when the manager was there first (%s)', (_name, wrap) => {
  const manager = createFakeManager();
  show(manager, wrap);

  act(() => manager.command('track.select', { trackIndex: 1 }));
  expect(switchTrack.mock.calls).toEqual([[0, 1]]);
  act(() => manager.command('UPDATE_PROFILE', { latency: 120 }));
  expect(player.config.latency).toBe(120);
  act(() => manager.command('session.join_mode', { mode: 'spectator' }));
  expect(player.config.hidePitch).toBe(true);
  act(() => manager.command('restart'));
  expect(audio.currentTime).toBe(7);
  act(() => manager.command('exit'));
  expect(onExit).toHaveBeenCalledTimes(1);
});

it('follows a new manager and leaves nothing listening on the old one or after the end', () => {
  const [first, second] = [createFakeManager(), createFakeManager()];
  show(null);
  show(first);
  show(second);
  expect(first.listeners.size).toBe(0);
  act(() => second.command('exit'));
  expect(onExit).toHaveBeenCalledTimes(1);

  act(() => root.render(null));
  expect(second.listeners.size).toBe(0);
});
