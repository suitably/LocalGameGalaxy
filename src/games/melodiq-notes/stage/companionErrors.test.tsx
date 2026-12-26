// @vitest-environment happy-dom
/** #2144: a companion request that fails says so in the app language, not in the server's English. */
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import {
  getSongMarks,
  rescanLibrary,
  updateSongMeta,
} from '../../../lib/companion/notesLibraryApi';
import { listLibrarySongs, type CompanionSong } from '../../../lib/companion/songScoresApi';
import { LibraryRescanButton } from './components/LibraryRescanButton';
import { importScoreFile, replaceSongRecording } from './logic/batchImport';
import { importRecording } from './logic/youtubeImport';
import { useBatchImport } from './useBatchImport';
import { useFolderAlignment } from './useFolderAlignment';
import { useRecordingReplace } from './useRecordingReplace';
import { useSongFilesManager } from './useSongFilesManager';
import { useSongLoads } from './useSongLoads';
import type { StageSongState } from './useStageSong';
import { useYouTubeImport } from './useYouTubeImport';

const i18n = vi.hoisted(() => {
  const inLanguage = (lng: string) => (key: string, values?: { error?: string }) =>
    `${lng}:${key}${values?.error ? ` ${values.error}` : ''}`;
  return { de: inLanguage('de'), en: inLanguage('en'), t: inLanguage('de') };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: i18n.t }) }));
vi.mock('../../../lib/companion/notesLibraryApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSongMarks: vi.fn(),
  rescanLibrary: vi.fn(),
  updateSongMeta: vi.fn(),
}));
vi.mock('../../../lib/companion/songScoresApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listLibrarySongs: vi.fn(),
}));
vi.mock('./logic/batchImport', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  importScoreFile: vi.fn(),
  replaceSongRecording: vi.fn(),
}));
vi.mock('./logic/youtubeImport', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  importRecording: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const DENIED = new CompanionRequestError(403, 'Missing permission');
const DENIED_TEXT = 'de:server.error.denied (Missing permission)';
const OFFLINE = new TypeError('Failed to fetch');
const OFFLINE_TEXT = 'de:server.error.offline';

const song = {
  id: 's1',
  title: 'Song',
  artist: 'Band',
  audio: '/mix.mp3',
  scores: [{ file: 'score.musicxml', url: '/score.musicxml', hasMarks: false }],
} as unknown as CompanionSong;
const file = new File(['x'], 'score.musicxml');

let cleanup = () => {};
/** Renders a hook; `current()` is its last result. */
async function show<T>(useHook: () => T) {
  let result: T;
  function Host() {
    const value = useHook();
    useEffect(() => {
      result = value;
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  const render = () => act(async () => root.render(<Host />));
  await render();
  cleanup = () => act(() => root.unmount());
  return { current: () => result, render };
}

beforeEach(() => {
  i18n.t = i18n.de;
});
afterEach(() => {
  cleanup();
  cleanup = () => {};
  vi.unstubAllGlobals();
});

it('a song that does not load, in the language chosen since', async () => {
  const { current, render } = await show(useSongLoads);
  const { run } = current();
  await act(async () => void (await run('Song', () => Promise.reject(DENIED))));
  expect(current().error).toBe(DENIED_TEXT);

  i18n.t = i18n.en;
  await render();
  expect(current().error).toBe('en:server.error.denied (Missing permission)');
  // a new `run` would make the stage open the song of the last visit again
  expect(current().run).toBe(run);
});

it('a file that cannot be read keeps its own message', async () => {
  const { current } = await show(useSongLoads);
  await act(
    async () => void (await current().run('Song', () => Promise.reject(new Error('no notes')))),
  );
  expect(current().error).toBe('no notes');
});

it('song files that are not saved', async () => {
  vi.mocked(updateSongMeta).mockRejectedValue(DENIED);
  const { current } = await show(() => useSongFilesManager(song));
  await act(async () => current().setLabel('score.musicxml', 'Bass'));
  await act(async () => void (await current().save()));
  expect(current().error).toBe(DENIED_TEXT);
});

it('marks that are not saved with the song files', async () => {
  const { current } = await show(() => useSongFilesManager(song));
  await act(async () => void (await current().storeAll(() => Promise.reject(OFFLINE))));
  expect(current().error).toBe(OFFLINE_TEXT);
});

it('a recording that is not replaced', async () => {
  vi.mocked(replaceSongRecording).mockRejectedValue(DENIED);
  const { current } = await show(() => useRecordingReplace(song, () => {}));
  await act(async () => current().start('https://youtu.be/x'));
  expect(current().run).toEqual({ kind: 'failed', error: DENIED_TEXT });
});

it('a score of a batch that is not imported', async () => {
  vi.mocked(importScoreFile).mockRejectedValue(OFFLINE);
  const { current } = await show(useBatchImport);
  await act(async () => current().start([file]));
  expect(current().items[0].status).toEqual({ kind: 'failed', error: OFFLINE_TEXT });
});

it('a YouTube import and its list of song folders', async () => {
  vi.mocked(importRecording).mockRejectedValue(DENIED);
  vi.mocked(listLibrarySongs).mockRejectedValue(OFFLINE);
  const stage = { origin: null, currentScoreFile: () => file } as unknown as StageSongState;
  const { current } = await show(() => useYouTubeImport(stage));
  await act(async () => current().refreshSongs());
  await act(async () => void (await current().start({ title: 'Song', artist: 'Band' }, null)));
  expect(current().songsError).toBe(OFFLINE_TEXT);
  expect(current().run).toEqual({ kind: 'failed', error: DENIED_TEXT });
});

it('a score of a song folder that is not aligned', async () => {
  // the recording is there; the server answers 403 for the score file that is gone
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(new Response('', { status: url.endsWith('score.musicxml') ? 403 : 200 })),
  );
  vi.mocked(getSongMarks).mockResolvedValue(null);
  const { current } = await show(() => useFolderAlignment(song));
  await act(async () => current().align('score.musicxml'));
  expect(current().rows['score.musicxml'].error).toBe('de:server.error.not_found');
});

it('a library that is not scanned again', async () => {
  vi.mocked(rescanLibrary).mockRejectedValue(DENIED);
  const box = document.createElement('div');
  const root = createRoot(box);
  await act(async () => root.render(<LibraryRescanButton onDone={() => {}} />));
  cleanup = () => act(() => root.unmount());
  await act(async () => box.querySelector('button')?.click());
  expect(box.textContent).toContain(`action_error ${DENIED_TEXT}`);
});
