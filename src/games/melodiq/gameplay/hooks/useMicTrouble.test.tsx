// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ClientEngineContext, type ClientEngineContextType } from '../../phoneClientContext';
import { MicFailedNotice } from '../components/MicFailedNotice';
import type { SessionRole } from '../logic/sessionRole';
import { PlayerRuntime } from './PlayerRuntime';
import { useMicTrouble } from './useMicTrouble';

const mic = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('../../audio/MicrophoneManager', () => ({
  MicrophoneManager: class {
    start = mic.start;
    stop = async () => {};
  },
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, values?: { names?: string }) =>
      key.replace('melodiq.mic_failed.', '') + (values?.names ? `:${values.names}` : ''),
  }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const HOST: SessionRole = { kind: 'host', hasTv: false };
let host: HTMLElement;
let root: Root;

function Stage({ players, role }: { players: PlayerRuntime[]; role: SessionRole }) {
  const trouble = useMicTrouble(players, role);
  return trouble && <MicFailedNotice trouble={trouble} />;
}

const singer = (name: string) => new PlayerRuntime({ id: name, name, hue: 1, deviceId: 'mic' });
const failStart = (p: PlayerRuntime) => act(async () => void (await p.start().catch(() => {})));
const button = (text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === text)!;

beforeEach(() => {
  mic.start.mockReset().mockRejectedValue(new DOMException('no', 'NotAllowedError'));
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => act(async () => root.unmount()));

it('names the singers whose microphone did not open and hides once a retry works (#1468)', async () => {
  const players = [singer('Ada'), singer('Bo')];
  await act(async () => root.render(<Stage players={players} role={HOST} />));
  expect(host.textContent).toBe('');

  await failStart(players[0]);
  expect(host.textContent).toContain('singers:Ada denied');
  await failStart(players[1]);
  expect(host.textContent).toContain('singers:Ada, Bo');

  mic.start.mockResolvedValue(undefined);
  await act(async () => button('retry').click());
  expect(host.textContent).toBe('');
  expect(players.map((p) => p.micFailure)).toEqual([null, null]);
});

it('can be put away', async () => {
  const players = [singer('Ada')];
  await act(async () => root.render(<Stage players={players} role={HOST} />));
  await failStart(players[0]);
  await act(async () => button('dismiss').click());
  expect(host.textContent).toBe('');
});

it('shows a phone its own microphone and a TV nothing', async () => {
  const players = [singer('Ada')];
  await failStart(players[0]);
  const engine = { micFailure: 'unavailable', retryMic: vi.fn(), setMicOff: vi.fn() };
  const show = (role: SessionRole) =>
    act(async () =>
      root.render(
        <ClientEngineContext.Provider value={engine as unknown as ClientEngineContextType}>
          <Stage players={players} role={role} />
        </ClientEngineContext.Provider>,
      ),
    );
  await show({ kind: 'client' });
  expect(host.textContent).toContain('you unavailable');
  await act(async () => button('retry').click());
  expect(engine.retryMic).toHaveBeenCalledTimes(1);

  // the phone watches from here on; its mic off is what tells the host to hide the lane
  await act(async () => button('dismiss').click());
  expect(engine.setMicOff).toHaveBeenCalledWith(true);

  await show({ kind: 'mirror', tvLayout: true });
  expect(host.textContent).toBe('');
});
