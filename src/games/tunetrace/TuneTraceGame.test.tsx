// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { YTPlayerOptions } from '../../modules/youtube';
import { deleteDeck, saveDecks } from './logic/library';
import { TuneTraceGame } from './TuneTraceGame';

const header = vi.hoisted(() => ({ setMenuItems: () => {}, setHomeAction: vi.fn() }));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('react-i18next', async (original) => {
  const t = (key: string, o?: object) => `${key} ${o ? Object.values(o).join(' ') : ''}`.trim();
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});
const camera = vi.hoisted(() => ({ scan: (_: string) => {} }));
vi.mock('../../components/connection/QRScannerDialog', () => ({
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
  events: {} as YTPlayerOptions['events'],
  player: { playVideo: vi.fn(), pauseVideo: vi.fn(), destroy: vi.fn() },
}));
vi.mock('../../modules/youtube', async (original) => ({
  ...(await original<typeof import('../../modules/youtube')>()),
  ensureYouTubeIframeApi: () => Promise.resolve(),
  createYouTubePlayer: (_: unknown, { videoId, events }: YTPlayerOptions) => {
    youtube.videos.push(videoId);
    youtube.events = events;
    return youtube.player;
  },
}));

const SONGS = [
  { title: 'Card song', artist: 'Someone', year: '1984', youtubeId: 'abcdefghijk' },
  { title: 'Other tune', artist: 'Someone', year: '1999', youtubeId: 'bcdefghijkl' },
];

const device = vi.hoisted(() => ({ host: false, answer: vi.fn() }));
vi.mock('../../lib/deviceSongs', () => ({
  isDeviceSongHost: () => device.host,
  answerOnDevice: device.answer,
}));
const server = vi.hoisted(() => ({ enabled: false, search: vi.fn() }));
vi.mock('../../lib/companion/songScoresApi', () => ({
  isCompanionEnabled: () => server.enabled,
}));
vi.mock('../../lib/companion/songDownloadApi', () => ({ searchYouTube: server.search }));

let root: Root;
const text = () => document.body.textContent ?? '';
const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="button"]')].find((b) =>
    b.textContent?.startsWith(label),
  );
const press = (label: string) => act(async () => button(label)!.click());
const event = (name: 'onReady' | 'onStateChange' | 'onError', data?: number) =>
  act(async () => youtube.events[name]?.({ target: youtube.player as never, data }));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  youtube.videos = [];
  server.enabled = false;
  server.search.mockReset();
  device.host = false;
  vi.clearAllMocks();
  await deleteDeck('bbbb0001');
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
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
});

it('loads nothing from YouTube before the player allows it', async () => {
  await press('My deck');
  expect(text()).toContain('games.tunetrace.youtube.title');
  await press('common.cancel');
  expect(youtube.videos).toEqual([]);

  await press('My deck');
  await press('games.tunetrace.youtube.allow');
  expect(youtube.videos).toHaveLength(1);
});

it('keeps the song secret until the solution is shown, then plays another one', async () => {
  await press('My deck');
  await press('games.tunetrace.youtube.allow');
  const [song, other] = SONGS[0].youtubeId === youtube.videos[0] ? SONGS : [...SONGS].reverse();
  await event('onReady');
  await press('games.tunetrace.play.play');
  expect(youtube.player.playVideo).toHaveBeenCalledOnce();
  await event('onStateChange', 1);
  await press('games.tunetrace.play.pause');
  expect(youtube.player.pauseVideo).toHaveBeenCalledOnce();
  expect(text()).not.toContain(song.title);
  expect(document.querySelector('[data-testid="song-cover"]')).not.toBeNull();

  await press('games.tunetrace.play.reveal');
  expect(text()).toContain(song.title);
  expect(text()).toContain(song.year);
  expect(document.querySelector('[data-testid="song-cover"]')).toBeNull();

  await press('games.tunetrace.play.next');
  expect(youtube.videos).toHaveLength(2);
  expect(youtube.videos[1]).toBe(other.youtubeId);
  expect(youtube.player.destroy).toHaveBeenCalledOnce();
  await event('onError');
  expect(text()).toContain('games.tunetrace.play.unavailable');
});

it('plays a scanned card, says why another code does not work, and goes back', async () => {
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('nonsense'));
  expect(text()).toContain('games.tunetrace.scan.no_card');
  await act(async () => camera.scan('https://www.hitstergame.com/de/deck1/00001'));
  expect(youtube.videos).toEqual(['abcdefghijk']);
  expect(button('games.tunetrace.play.next_card')).toBeDefined();

  const back = header.setHomeAction.mock.lastCall?.[0] as () => void;
  await act(async () => back());
  expect(text()).toContain('games.tunetrace.playlists.title');
});

const shows = (content: string) =>
  vi.waitFor(async () => {
    await act(async () => {});
    expect(text()).toContain(content);
  });

it('loads the deck of an unknown card and plays the card right away', async () => {
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('https://www.hitstergame.com/en/bbbb0001/00001'));
  expect(text()).toContain('games.tunetrace.scan.missing_title');
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.play.question');
  expect(youtube.videos).toEqual(['bbbbbbbbbbb']);
});

it('loads the ticked decks from the online collection', async () => {
  await press('games.tunetrace.load.open');
  await shows('Party');
  // The deck of the player's own language is ticked, the other one is not.
  const ticks = [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  // All, own country, its deck, other country, its deck.
  const ticked = () => ticks.map((tick) => tick.checked);
  expect(ticked()).toEqual([false, true, true, false, false]);
  await act(async () => ticks[3].click());
  expect(ticked()).toEqual([true, true, true, true, true]);
  await act(async () => ticks[3].click());
  await press('games.tunetrace.load.button 1');
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('Party')).toBeDefined();
  });
});

it('offers to load playlists when there are none', async () => {
  await act(async () => void (await deleteDeck('deck1')));
  await act(async () => void (await deleteDeck('bbbb0001')));
  await shows('games.tunetrace.playlists.empty');
  await press('games.tunetrace.load.title');
  await shows('games.tunetrace.load.all');
});

it('tries other videos when one is blocked: from the decks, then from a search', async () => {
  server.enabled = true;
  server.search.mockResolvedValue([
    { id: 'abcdefghijk', duration: 200 },
    { id: 'ccccccccccc', duration: 200 },
  ]);
  const twin = { title: 'Card song (Live)', artist: 'Someone', youtubeId: 'ddddddddddd' };
  await act(async () => void (await saveDecks([{ id: 'deck2', cards: { '00001': twin } }])));
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await event('onError', 150);
  expect(youtube.videos).toEqual(['abcdefghijk', 'ddddddddddd']);
  expect(server.search).not.toHaveBeenCalled();
  await event('onError', 150);
  expect(server.search).toHaveBeenCalledExactlyOnceWith('Someone Card song');
  expect(youtube.videos.at(-1)).toBe('ccccccccccc');
  expect(text()).not.toContain('games.tunetrace.play.unavailable');
  await event('onError', 150);
  expect(youtube.videos).toHaveLength(3);
  expect(text()).toContain('games.tunetrace.play.unavailable');
  await deleteDeck('deck2');
});

it('searches on the device in the Android app, without a server', async () => {
  device.host = true;
  device.answer.mockResolvedValue([{ id: 'eeeeeeeeeee', duration: 200 }]);
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await event('onError', 150);
  expect(device.answer).toHaveBeenCalledExactlyOnceWith(
    '/api/youtube/search?q=Someone+Card+song',
    {},
  );
  expect(server.search).not.toHaveBeenCalled();
  expect(youtube.videos.at(-1)).toBe('eeeeeeeeeee');
});
