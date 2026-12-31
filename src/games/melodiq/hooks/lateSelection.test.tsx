// @vitest-environment happy-dom
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song, SongMeta } from '../db';
import type { TvControlMessage } from '../logic/syncChannels';
import { useSongSelection } from './useSongSelection';
import { useTVMode } from './useTVMode';
import { useTvScreenMedia } from './useTvScreenMedia';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./usePhoneQueueRoom', () => ({ useQueueRequestSender: () => () => true }));
vi.mock('./useMelodiqInvite', () => ({
  useMelodiqQrInvite: () => ({ roomUrl: null, directUrl: '' }),
}));
vi.mock('./useSongRequestFeedback', () => ({ useSongRequestFeedback: () => () => {} }));

// The party's data channels are replaced; the media transfer with its generations is the real one
const tv = vi.hoisted(() => ({ connected: true, sent: [] as TvControlMessage[] }));
const send = (message: TvControlMessage) => void tv.sent.push(message);
const noop = () => {};
const SCREENS = ['tv'];
vi.mock('./useTvScreenClients', () => ({
  useTvScreenClients: () => {
    const media = useTvScreenMedia({
      send,
      sendFrame: noop,
      screenIds: SCREENS,
      isInvited: () => true,
    });
    return {
      isConnected: tv.connected,
      send,
      disconnect: noop,
      forgetSong: noop,
      sendSongMedia: (song: Song) => media.sendSongMedia(song, () => SCREENS),
    };
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** A promise the test settles itself. */
function deferred<T>() {
  let resolve: (value: T) => void = noop;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const meta = (id: string, over: Partial<SongMeta> = {}): SongMeta => ({
  id,
  title: `Title ${id}`,
  artist: 'Artist',
  ...over,
});
/** A song of a local folder whose file can be read once the test says so. */
function localSong(id: string) {
  const file = deferred<File>();
  const handle = { kind: 'file', name: `${id}.mp3`, getFile: () => file.promise };
  const song = { ...meta(id), audio: handle, txtContent: '' } as unknown as Song;
  return { song, finishTransfer: () => file.resolve(new File([], `${id}.mp3`)) };
}

let lookups: Record<string, Promise<Song | undefined>>;
const setCurrentView = vi.fn();
const setNowPlaying = vi.fn();
const addToQueue = vi.fn();
let host: ReturnType<typeof useSongSelection> & {
  selectedSong: Song | SongMeta | null;
  remoteSong: SongMeta | null;
  singers: unknown;
};

function Host() {
  const [selectedSong, setSelectedSong] = useState<Song | SongMeta | null>(null);
  const [remoteSong, setRemoteSong] = useState<SongMeta | null>(null);
  const [singers, setActiveParticipants] = useState<unknown>(null);
  const { isTVConnected, playSongOnTV, sendRemoteCommand } = useTVMode();
  const selection = useSongSelection({
    isClient: false,
    clientRole: null,
    isTVConnected,
    selectedSong,
    remoteSong,
    restoredSong: null,
    getSongById: (id) => lookups[id],
    addToQueue,
    takeFromQueue: () => null,
    returnToQueue: () => {},
    setNowPlaying,
    playSongOnTV,
    sendRemoteCommand,
    setFeedbackMessage: noop,
    setRestoredSong: noop,
    setSessionInstanceId: noop,
    setSelectedSong,
    setRemoteSong,
    setActiveParticipants,
    setCurrentView,
  });
  useEffect(() => {
    host = { ...selection, selectedSong, remoteSong, singers };
  });
  return null;
}

let cleanup = noop;
function startHost(isTVConnected: boolean) {
  tv.connected = isTVConnected;
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
  cleanup = () => act(() => root.unmount());
}
const singer = (id: string) => [{ id, name: id }] as never;
const playedOnTv = () =>
  tv.sent
    .filter((m) => m.type === 'PLAY_SONG')
    .map((m) => (m as { payload: { songId: string } }).payload.songId);

beforeEach(() => {
  tv.sent = [];
  lookups = {};
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('a song picked while an older one is still starting (#1301)', () => {
  it('stays on the host and the TV when the files of the older one arrive', async () => {
    const a = localSong('a');
    lookups = { a: Promise.resolve(a.song), b: Promise.resolve(meta('b') as Song) };
    startHost(true);

    let first: Promise<unknown> = Promise.resolve();
    await act(async () => void (first = host.handleSelectSong(meta('a'), true, singer('ann'))));
    await act(async () => void (await host.handleSelectSong(meta('b'), true, singer('bob'))));
    expect(playedOnTv()).toEqual(['b']);

    a.finishTransfer();
    await act(async () => expect(await first).toBeUndefined());

    expect(playedOnTv()).toEqual(['b']);
    expect(host.selectedSong?.id).toBe('b');
    expect(host.remoteSong?.id).toBe('b');
    expect(host.singers).toMatchObject([{ id: 'bob' }]);
    expect(setNowPlaying).toHaveBeenLastCalledWith(meta('b'));
  });

  it('keeps the TV waiting for a download instead of playing the older song', async () => {
    const a = localSong('a');
    const download = meta('dl', { isDownloading: true, jobId: 'j1' });
    lookups = { a: Promise.resolve(a.song), dl: Promise.resolve(undefined) };
    startHost(true);

    let first: Promise<unknown> = Promise.resolve();
    await act(async () => void (first = host.handleSelectSong(meta('a'), true)));
    await act(async () => void (await host.handleSelectSong(download, true)));
    a.finishTransfer();
    await act(async () => void (await first));

    expect(playedOnTv()).toEqual([]);
    expect(host.selectedSong?.id).toBe('dl');
    expect(setCurrentView).toHaveBeenLastCalledWith('DownloadWait');
  });

  it('wins without a TV when the older one is read later', async () => {
    const a = deferred<Song | undefined>();
    lookups = { a: a.promise, b: Promise.resolve(meta('b') as Song) };
    startHost(false);

    let first: Promise<unknown> = Promise.resolve();
    await act(async () => void (first = host.handleSelectSong(meta('a'), true)));
    await act(async () => void (await host.handleSelectSong(meta('b'), true)));
    a.resolve(meta('a') as Song);
    await act(async () => void (await first));

    expect(host.selectedSong?.id).toBe('b');
    expect(setNowPlaying).toHaveBeenLastCalledWith(meta('b'));
  });

  it('a request from a phone waits in the queue instead of replacing it', async () => {
    const a = localSong('a');
    lookups = { a: Promise.resolve(a.song), b: Promise.resolve(meta('b') as Song) };
    startHost(true);
    let first: Promise<unknown> = Promise.resolve();
    await act(async () => void (first = host.handleSelectSong(meta('a'), true)));
    await act(async () => {
      const outcome = await host.handleSelectSong(meta('b'), false, undefined, 'Bob', 'bob');
      expect(outcome).toEqual({ status: 'queued' });
    });
    a.finishTransfer();
    await act(async () => void (await first));
    expect(addToQueue).toHaveBeenCalledWith(meta('b'), 'Bob', 'bob');
    expect(host.selectedSong?.id).toBe('a');
  });

  it('a single local song still starts on both once its files are there', async () => {
    const a = localSong('a');
    lookups = { a: Promise.resolve(a.song) };
    startHost(true);
    let first: Promise<unknown> = Promise.resolve();
    await act(async () => void (first = host.handleSelectSong(meta('a'), true)));
    expect(host.selectedSong).toBeNull();
    a.finishTransfer();
    await act(async () => expect(await first).toEqual({ status: 'started' }));
    expect(playedOnTv()).toEqual(['a']);
    expect(host.selectedSong?.id).toBe('a');
  });
});
