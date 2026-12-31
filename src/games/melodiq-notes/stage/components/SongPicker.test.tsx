// @vitest-environment happy-dom
import { createTheme, ThemeProvider } from '@mui/material';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPairing } from '../../../../lib/companion/serverPairing';
import { localeT } from '../../../../lib/testing/localeT';
import { DEMO_SONGS } from '../../demoSongs';
import { StageEngine } from '../engine/StageEngine';
import { useStageSong } from '../useStageSong';
import { SongPicker } from './SongPicker';

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock('../../hooks/useSongLibrary', () => ({
  useSongLibrary: () => ({
    librarySongs: [],
    storedFolders: [],
    folders: [],
    isSyncing: false,
  }),
}));
vi.mock('../../../../components/connection/setup/ServerSetupDialog', () => ({
  ServerSetupDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? <button onClick={onClose}>setup wizard</button> : null,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const [ODE, TWINKLE, FRERE] = DEMO_SONGS.map((s) => s.title);
const NEEDED = localeT('en')('games.melodiq_notes.stage.server_needed');
/** Only the library of a server that answered shows this. */
const LIBRARY = 'Import several scores';
const engine = new StageEngine();
const theme = createTheme();
const closed = vi.fn();
let title: string | undefined;

function Stage() {
  const state = useStageSong(engine, { title: ODE, xml: DEMO_SONGS[0].xmlContent });
  useEffect(() => {
    title = state.origin?.title;
  });
  return <SongPicker open onClose={closed} state={state} />;
}

let cleanup = () => {};
async function openPicker() {
  const root = createRoot(document.createElement('div'));
  cleanup = () => act(() => root.unmount());
  await act(async () =>
    root.render(
      <ThemeProvider theme={theme}>
        <Stage />
      </ThemeProvider>,
    ),
  );
}
const text = () => document.body.textContent ?? '';
const tab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const tap = (label: string) =>
  act(async () => {
    const all = [...document.querySelectorAll<HTMLElement>('button')];
    const button = all.find((b) => b.textContent?.startsWith(label));
    if (!button) throw new Error(`No button "${label}" in: ${text()}`);
    button.click();
  });

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal('fetch', fetchMock);
const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  localStorage.clear();
  closed.mockClear();
  fetchMock.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('without a paired server (#1379)', () => {
  it('opens on this device, and all three built-in songs play in turn', async () => {
    await openPicker();
    expect(tab()).toBe('This device');
    for (const song of [TWINKLE, FRERE, ODE]) {
      await tap(song);
      expect(title).toBe(song);
    }
    expect(closed).toHaveBeenCalledTimes(3);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('says on the Server tab what is needed, and asks no server', async () => {
    await openPicker();
    await tap('Server');
    expect(text()).toContain(NEEDED);
    expect(text()).not.toContain(LIBRARY);
    await tap('Try again');
    expect(text()).toContain(NEEDED);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/'))).toEqual([]);
  });

  it('lists the library as soon as a server was set up', async () => {
    await openPicker();
    await tap('Server');
    await tap('Set up');
    applyPairing('http://localhost:3000', 'key');
    fetchMock.mockImplementation(() => answer([]));
    await tap('setup wizard');
    expect(text()).toContain(LIBRARY);
    expect(text()).not.toContain(NEEDED);
  });
});

describe('with a paired server', () => {
  beforeEach(() => applyPairing('http://localhost:3000', 'key'));

  it('opens on its library', async () => {
    fetchMock.mockImplementation(() => answer([]));
    await openPicker();
    expect(tab()).toBe('Server');
    expect(text()).toContain(LIBRARY);
  });

  it('stays on the library while the player looks through it', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => answer([]));
    await openPicker();
    expect(text()).toContain(LIBRARY);
    await act(async () => vi.advanceTimersByTime(5000));
    expect(tab()).toBe('Server');
  });

  it.each([
    ['does not answer', () => Promise.reject(new TypeError('Failed to fetch')), 'Failed to fetch'],
    ['refuses the key', () => answer({ error: 'Unauthorized.' }, 401), 'Unauthorized'],
  ])('that %s: opens on this device, the reason goes to the log', async (_, reply, reason) => {
    fetchMock.mockImplementation(reply);
    await openPicker();
    expect(tab()).toBe('This device');
    await tap('Server');
    expect(text()).toContain(NEEDED);
    expect(text()).not.toContain(reason);
    expect(String(vi.mocked(console.warn).mock.calls[0])).toContain(reason);

    fetchMock.mockImplementation(() => answer([]));
    await tap('Try again');
    expect(text()).toContain(LIBRARY);
  });

  it('that hangs: shows this device after a while', async () => {
    vi.useFakeTimers();
    fetchMock.mockReturnValue(new Promise(() => {}));
    await openPicker();
    expect(tab()).toBe('Server');
    await act(async () => vi.advanceTimersByTime(5000));
    expect(tab()).toBe('This device');
  });
});
