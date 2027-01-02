/** The game with YouTube, camera, server and app replaced, for its test files. */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { expect, vi } from 'vitest';
import type { YTPlayerOptions } from '../../../modules/youtube';
import { deleteDeck, saveCorrection, saveDecks } from '../logic/library';
import { TuneTraceGame } from '../TuneTraceGame';

const header = vi.hoisted(() => ({ setMenuItems: vi.fn(), setHomeAction: vi.fn() }));
vi.mock('../../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('react-i18next', async (original) => {
  const t = (key: string, o?: object) => `${key} ${o ? Object.values(o).join(' ') : ''}`.trim();
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});
const camera = vi.hoisted(() => ({ scan: (_: string) => {} }));
vi.mock('../../../components/connection/QRScannerDialog', () => ({
  QRScannerDialog: ({
    onScan,
    description,
  }: {
    onScan: (s: string) => void;
    description: string;
  }) => {
    camera.scan = onScan;
    return <p>{description}</p>;
  },
}));
const youtube = vi.hoisted(() => ({
  videos: [] as string[],
  /** Player parameters of each of them. */
  vars: [] as YTPlayerOptions['playerVars'][],
  events: {} as YTPlayerOptions['events'],
  player: {
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    seekTo: vi.fn(),
    getCurrentTime: vi.fn(() => 0),
    getDuration: vi.fn(() => 200),
    destroy: vi.fn(),
  },
}));
vi.mock('../../../modules/youtube', async (original) => ({
  ...(await original<typeof import('../../../modules/youtube')>()),
  ensureYouTubeIframeApi: () => Promise.resolve(),
  createYouTubePlayer: (_: unknown, { videoId, playerVars, events }: YTPlayerOptions) => {
    youtube.videos.push(videoId);
    youtube.vars.push(playerVars);
    youtube.events = events;
    return youtube.player;
  },
}));

export const SONGS = [
  { title: 'Card song', artist: 'Someone', year: '1984', youtubeId: 'abcdefghijk' },
  { title: 'Other tune', artist: 'Someone', year: '1999', youtubeId: 'bcdefghijkl' },
];

const device = vi.hoisted(() => ({ host: false, answer: vi.fn() }));
vi.mock('../../../lib/deviceSongs', () => ({
  isDeviceSongHost: () => device.host,
  hasSongBackend: () => device.host || server.enabled,
  answerOnDevice: device.answer,
}));
const server = vi.hoisted(() => ({ enabled: false, search: vi.fn() }));
vi.mock('../../../lib/companion/companionSettings', async (original) => ({
  ...(await original<typeof import('../../../lib/companion/companionSettings')>()),
  companionConnection: () => (server.enabled ? { url: 'http://server', token: 'token' } : null),
}));
vi.mock('../../../lib/companion/songDownloadApi', () => ({ searchYouTube: server.search }));

let root: Root;
export const text = () => document.body.textContent ?? '';
export const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="button"]')].find((b) =>
    b.textContent?.startsWith(label),
  );
export const press = (label: string) => act(async () => button(label)!.click());
export const event = (name: 'onReady' | 'onStateChange' | 'onError', data?: number) =>
  act(async () => youtube.events[name]?.({ target: youtube.player as never, data }));

/** Opens the game with one deck on the device. */
export async function openGame() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  youtube.videos = [];
  youtube.vars = [];
  server.enabled = false;
  server.search.mockReset();
  device.host = false;
  vi.clearAllMocks();
  await deleteDeck('bbbb0001');
  await saveCorrection(SONGS[0], null);
  await saveDecks([
    {
      id: 'deck1',
      name: 'My deck',
      cards: { '00001': SONGS[0], '00002': SONGS[1] },
    },
  ]);
  const files: Record<string, string> = {
    'playlists.csv': 'File,Game\nhitster-en-bbbb0001.csv,Party\nhitster-nl.csv,Dutch\n',
    'hitster-en-bbbb0001.csv':
      'Card#,Title,Artist,Year,URL\n1,New song,X,1999,https://youtu.be/bbbbbbbbbbb\n',
  };
  vi.stubGlobal('fetch', async (address: string) => {
    const file = files[address.split('/').at(-1)!];
    return new Response(file, { status: file ? 200 : 404 });
  });
  await render();
}

async function render() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <TuneTraceGame />
      </ThemeProvider>,
    ),
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(text()).toContain('My deck');
  });
}

export async function closeGame() {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
}

/** What a reload does: nothing stays but the storage of the device. */
export async function reload() {
  await closeGame();
  await render();
}

export const eventually = (check: () => void | Promise<void>) =>
  vi.waitFor(async () => {
    await act(async () => {});
    await check();
  });
export const shows = (content: string) => eventually(() => expect(text()).toContain(content));

/** The last one: a dialog comes after the page, which can have a field with the same label. */
const field = (label: string) =>
  [...document.querySelectorAll('label')].filter((l) => l.textContent === label).at(-1)!
    .control as HTMLInputElement;
export const type = (label: string, value: string) =>
  act(async () => {
    const input = field(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
export const link = (label: string) =>
  [...document.querySelectorAll('a')].find((a) => a.textContent === label)!;

export { camera, device, header, server, youtube };
