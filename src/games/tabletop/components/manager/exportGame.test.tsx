// @vitest-environment happy-dom
/**
 * #2294: the file a game is exported to holds its images and no server key. Runs the game manager
 * with the real importer and exporter; the server is a stub of `fetch` that no longer has the files
 * whose name starts with "gone", and the browser's download is caught at `createObjectURL`.
 */
import 'fake-indexeddb/auto';
import { act, type ComponentProps } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../../../hooks/notifyContextCore';
import * as settings from '../../../../lib/companion/companionSettings';
import * as saving from '../../../../lib/saveFile';
import { realTexts } from '../../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { parsePcioFile } from '../../logic/pcioParser';
import { parseServerGame } from '../../logic/tabletopServerApi';
import type { TabletopGameDefinition } from '../../logic/types';
import type { GameCardItem } from './GameCardItem';
import { GameManagerDialog } from './GameManagerDialog';

type CardProps = ComponentProps<typeof GameCardItem>;
const stubs = vi.hoisted(() => ({
  card: null as unknown,
  load: null as unknown,
  cached: new Map<string, Blob>(),
}));
// a blob of happy-dom does not survive a database
vi.mock('../../logic/assetCacheStore', () => ({
  idbAssetStore: {},
  getCachedBlobs: () => Promise.resolve(stubs.cached),
}));
vi.mock('../../hooks/useTabletopGames', () => {
  const server = {
    games: [{ id: 'A', name: 'A', supportedModes: ['solo'] }],
    serverConnected: true,
    reload: () => Promise.resolve(),
    loadGameFromServer: () => (stubs.load as () => Promise<unknown>)(),
  };
  return { useTabletopGames: () => server };
});
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('./GameCardItem', () => ({
  GameCardItem: (props: CardProps) => {
    stubs.card = props;
    return null;
  },
}));

const APP = 'http://localhost:3000';
/** The server names its images by another address than the app uses. */
const LAN = 'http://192.168.1.5:3000';
const KEY = 'SECRETKEY';
const media = (file: string) =>
  `${LAN}/tabletop/media?path=${encodeURIComponent(`/games/x/${file}`)}&token=${KEY}`;

/** A game from a folder of the server, as the app gets it. */
const serverGame = (files: string[], more: object = {}) =>
  parseServerGame(
    '0123456789abcdef',
    JSON.stringify({
      id: 'x',
      name: 'My Game',
      supportedModes: ['solo'],
      table: { width: 1600, height: 1000 },
      widgets: Object.fromEntries(
        files.map((file, zIndex) => [
          file,
          { id: file, type: 'token', x: 1, y: 2, width: 9, height: 9, zIndex, image: media(file) },
        ]),
      ),
      ...more,
    }),
    Object.fromEntries(files.map((file) => [file, media(file)])),
  );

const downloads: Blob[] = [];
const notify = vi.fn();
const show = mountForTests();
const server = vi.fn();

const exported = async (format: 'onExportJson' | 'onExportPcio', game: TabletopGameDefinition) => {
  stubs.load = () => Promise.resolve(game);
  await show(
    <NotifyContext.Provider value={notify}>
      <GameManagerDialog open onClose={vi.fn()} onPlayLocal={vi.fn()} onPlayParty={vi.fn()} />
    </NotifyContext.Provider>,
  );
  await act(async () => {
    (stubs.card as CardProps)[format]('A');
    await vi.waitFor(() => expect(downloads).toHaveLength(1));
  });
  const file = downloads[0];
  const again = await parsePcioFile(
    format === 'onExportJson' ? await file.text() : await file.arrayBuffer(),
  );
  const text = JSON.stringify(again) + (await file.text());
  return { again, text };
};
const imageOf = (game: TabletopGameDefinition, id: string) =>
  (game.widgets[id] as unknown as { image: string }).image;

beforeEach(async () => {
  await realTexts('en');
  downloads.length = 0;
  notify.mockReset();
  stubs.cached.clear();
  server.mockReset();
  server.mockImplementation(async (url: string) =>
    url.includes('gone')
      ? new Response('Access Denied or File Not Found', { status: 403 })
      : new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } }),
  );
  vi.stubGlobal('fetch', server);
  settings.setHelperUrl(APP);
  settings.setHelperToken(KEY);
  settings.setHelperActive(true);
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    downloads.push(blob as Blob);
    return 'blob:download';
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PICTURE = 'data:image/png;base64,AQID';
const FORMATS = ['onExportJson', 'onExportPcio'] as const;

it.each(FORMATS)('%s: the images are in the file, the key is not', async (format) => {
  const { again, text } = await exported(format, await serverGame(['a.png', 'b.png']));
  expect(text).not.toContain(KEY);
  expect(text).not.toContain('/tabletop/media');
  expect([imageOf(again, 'a.png'), imageOf(again, 'b.png')]).toEqual([PICTURE, PICTURE]);
  expect(again.name).toBe('My Game');
  expect(notify).not.toHaveBeenCalled();
});

it.each(FORMATS)('%s: names an image the server no longer has', async (format) => {
  const { again, text } = await exported(format, await serverGame(['a.png', 'gone.png']));
  expect(text).not.toContain(KEY);
  expect(imageOf(again, 'a.png')).toBe(PICTURE);
  expect(imageOf(again, 'gone.png')).toBeFalsy();
  expect(notify).toHaveBeenCalledExactlyOnceWith(
    'The file was exported, but 1 image could not be loaded and is missing from it. (gone.png)',
    'warning',
    undefined,
    { untilClosed: true },
  );
});

it('an image the server fails at does not cost the others', async () => {
  server.mockImplementation(async (url: string) =>
    url.includes('broken')
      ? new Response('', { status: 500 })
      : new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } }),
  );
  const files = ['broken.png', 'a.png', 'b.png', 'c.png', 'd.png', 'e.png'];
  const { again, text } = await exported('onExportJson', await serverGame(files));
  expect(text).not.toContain(KEY);
  expect(files.filter((file) => imageOf(again, file) === PICTURE)).toEqual(files.slice(1));
  expect(notify.mock.calls[0][0]).toContain('1 image could not be loaded');
});

const AWAY: [string, () => void, number][] = [
  ['does not answer', () => server.mockRejectedValue(new TypeError('Failed to fetch')), 4],
  ['refuses the key', () => server.mockResolvedValue(new Response('', { status: 401 })), 4],
  ['is switched off', () => settings.setHelperActive(false), 0],
];
it.each(AWAY)(
  'a server that %s: a file with the images of this device',
  async (_what, go, asked) => {
    go();
    const files = ['1.png', '2.png', '3.png', '4.png', '5.png', '6.png'];
    stubs.cached.set(media('6.png'), new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));
    const { again, text } = await exported('onExportJson', await serverGame(files));
    expect(text).not.toContain(KEY);
    expect(imageOf(again, '6.png')).toBe(PICTURE);
    expect(imageOf(again, '1.png')).toBeFalsy();
    expect(notify.mock.calls[0][0]).toContain('5 images could not be loaded');
    // the images still waiting are not asked for
    expect(server).toHaveBeenCalledTimes(asked);
  },
);

it('drops the key of an address inside a text', async () => {
  const nested = `${LAN}/tabletop/proxy-image?url=${encodeURIComponent(media('a.png'))}&token=${KEY}`;
  const ruleText = `<img src="${media('a.png')}"> <a href='${nested}'>x</a> ${media('b.png')}&x=1 https://a.example/?u=${encodeURIComponent(nested)}`;
  const { again, text } = await exported('onExportJson', await serverGame(['a.png'], { ruleText }));
  expect(text).not.toContain(KEY);
  expect(again.ruleText).toContain('&x=1');
});

it('refuses a Workshop game before it asks the server for its images', async () => {
  stubs.load = () => serverGame(['a.png'], { format: 'tts-workshop' });
  await show(
    <GameManagerDialog open onClose={vi.fn()} onPlayLocal={vi.fn()} onPlayParty={vi.fn()} />,
  );
  await act(async () => (stubs.card as CardProps).onExportJson('A'));
  await vi.waitFor(() =>
    expect(document.querySelector('[role=alert]')?.textContent).toContain(
      'belong to their authors',
    ),
  );
  expect(server).not.toHaveBeenCalled();
  expect(downloads).toHaveLength(0);
});

it('the Android app saves the file where the user wants it, and says when it cannot (#2558)', async () => {
  vi.spyOn(saving, 'lacksDownloads').mockReturnValue(true);
  const save = vi.spyOn(saving, 'saveFile').mockResolvedValue(false);
  const game = await serverGame(['gone.png']);
  stubs.load = () => Promise.resolve(game);
  await show(
    <NotifyContext.Provider value={notify}>
      <GameManagerDialog open onClose={vi.fn()} onPlayLocal={vi.fn()} onPlayParty={vi.fn()} />
    </NotifyContext.Provider>,
  );
  const press = () => act(async () => (stubs.card as CardProps).onExportPcio('A'));
  await press();
  await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0]).toMatch(/\.pcio$/);
  // No place chosen: no file that an image could be missing from
  expect(notify).not.toHaveBeenCalled();

  save.mockRejectedValue(new Error('No app on this device can save files'));
  await press();
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain('Exporting failed: The file could not be saved.'),
  );
});
