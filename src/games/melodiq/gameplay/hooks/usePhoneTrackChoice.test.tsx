// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ClientEngineContext, type ClientEngineContextType } from '../../phoneClientContext';
import type { LyricsPartChoice } from '../lyrics/LyricsPartContext';
import { reportTrackAssignment, usePhoneTrackChoice } from './usePhoneTrackChoice';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SPECTATOR = ['session.join_mode', { mode: 'spectator' }];

/** The hook under a phone engine with a real `micOff`; `send` records the commands to the host. */
function mountPhone() {
  const send = vi.fn();
  const seen = {} as { choice: LyricsPartChoice; micOff: boolean; connect: (on: boolean) => void };
  function Probe() {
    seen.choice = usePhoneTrackChoice({ clientDeviceId: 'phone' });
    return null;
  }
  function Phone() {
    const [micOff, setMicOff] = useState(false);
    const [isConnected, setConnected] = useState(true);
    seen.micOff = micOff;
    seen.connect = setConnected;
    const engine = { isConnected, micOff, setMicOff, sendClientCommand: send };
    return (
      <ClientEngineContext.Provider value={engine as unknown as ClientEngineContextType}>
        <Probe />
      </ClientEngineContext.Provider>
    );
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Phone />));
  return { send, seen, unmount: () => act(() => root.unmount()) };
}

const songInfo = (singing: boolean, trackIndex = 0) =>
  act(() => reportTrackAssignment({ tracks: ['A', 'B'], trackIndex, singing }));

describe('usePhoneTrackChoice', () => {
  it('turns the mic off at once and tells the host once (#1270)', () => {
    const { send, seen, unmount } = mountPhone();
    songInfo(true, 1);
    expect(seen.choice.activeTrack).toBe(1);

    act(() => seen.choice.leave());
    expect(seen.micOff).toBe(true);
    expect(seen.choice.activeTrack).toBeNull();
    songInfo(false, 1);
    expect(send.mock.calls).toEqual([SPECTATOR]);
    unmount();
  });

  it('stays off when the host lists the phone again: next song, new player after a reconnect', () => {
    const { send, seen, unmount } = mountPhone();
    songInfo(true);
    act(() => seen.choice.leave());
    songInfo(false);
    send.mockClear();

    songInfo(true);
    expect(seen.choice.activeTrack).toBeNull();
    expect(send.mock.calls).toEqual([SPECTATOR]);

    // Reported while the link is down: told as soon as it is back
    act(() => seen.connect(false));
    songInfo(true);
    expect(send).toHaveBeenCalledTimes(1);
    act(() => seen.connect(true));
    expect(send.mock.calls).toEqual([SPECTATOR, SPECTATOR]);
    unmount();
  });

  it('sings again after picking a part', () => {
    const { send, seen, unmount } = mountPhone();
    songInfo(true);
    act(() => seen.choice.leave());
    songInfo(false);
    send.mockClear();

    act(() => seen.choice.select(1, 2));
    expect(seen.micOff).toBe(false);
    songInfo(true, 1);
    expect(seen.choice.activeTrack).toBe(1);
    expect(send.mock.calls).toEqual([['track.select', { trackIndex: 1 }]]);
    unmount();
  });

  it('forgets a part it still asked for when the mic goes off', () => {
    const { send, seen, unmount } = mountPhone();
    songInfo(false);
    act(() => seen.choice.select(1, 2));
    act(() => seen.choice.leave());
    send.mockClear();
    songInfo(true, 0);
    expect(send.mock.calls).toEqual([SPECTATOR]);
    unmount();
  });
});
