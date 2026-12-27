// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { SongMeta } from '../db';
import { ensureScreenPass } from '../logic/screenPass';
import type { TvControlMessage } from '../logic/syncChannels';
import {
  encodeTvScreenFrames,
  readTvScreenMediaFrame,
  TvScreenFrameReader,
} from '../logic/tvScreen';
import { useTVMode } from './useTVMode';

// Replaced: the data channel, the party room's invite and the companion server
const net = vi.hoisted(() => {
  const listeners = new Set<(peerId: string, raw: unknown) => void>();
  const wire: { peerId: string; frame: unknown }[] = [];
  const screenPeers = ['tv', 'tv2', 'tv3'].map((id) => ({ peerId: id, deviceId: `screen-${id}` }));
  const manager = {
    on: (_type: string, listener: (peerId: string, raw: unknown) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getConnectedPeers: () => screenPeers,
    sendToPeer: (peerId: string, frame: unknown) => wire.push({ peerId, frame }),
  };
  return { listeners, wire, webRtc: { manager, screenPeers } };
});
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => net.webRtc }));
vi.mock('./useMelodiqInvite', () => ({ useMelodiqQrInvite: () => ({ roomUrl: null }) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const seen = {} as { tv: ReturnType<typeof useTVMode> };
function Host() {
  const tv = useTVMode();
  useEffect(() => void Object.assign(seen, { tv }));
  return null;
}

let root: Root;
const tvSends = (type: string, peerId = 'tv', pass: string | null = ensureScreenPass()) =>
  act(() => {
    const [frame] = encodeTvScreenFrames({ type, payload: { pass } }, 'x');
    for (const listener of [...net.listeners]) listener(peerId, frame);
  });

beforeEach(() => {
  net.wire.length = 0;
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
});
afterEach(() => act(() => root.unmount()));

describe("the host's companion key and a TV (#2159)", () => {
  const SERVER = 'http://server.example:3000';
  const KEY = 'HOST-KEY';
  const raw = (file: string) => `/media?path=${file}&token=${KEY}&v=1`;
  /** As the server sends a song, and as the song list keeps one. */
  const song = {
    id: 's',
    title: 'Song',
    artist: 'Artist',
    audio: raw('mix.mp3'),
    originalAudio: raw('mix.mp3'),
    video: `${SERVER}${raw('clip.mp4')}`,
    cover: raw('cover.jpg'),
    background: raw('bg.jpg'),
    scores: [{ file: 'a.mxl', url: raw('a.mxl'), hasMarks: false }],
  } as SongMeta;

  /** The server; `mediaKey` null: one from before the route. Numbers the keys it gives out. */
  const serve = (mediaKey: string | null) => {
    let issued = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      if (url !== `${SERVER}/api/media-key`) return new Response(`bytes of ${url}`);
      if (!mediaKey) return new Response('404 Not Found', { status: 404 });
      return new Response(JSON.stringify({ key: `${mediaKey}${++issued}` }));
    });
  };
  const play = () => act(async () => void (await seen.tv.playSongOnTV('s', song)));
  /** Everything one screen got: its messages, and all of it as text, media chunks decoded. */
  const got = (peerId: string) => {
    const mine = net.wire.filter((sent) => sent.peerId === peerId);
    const chunks = mine.map(({ frame }) => readTvScreenMediaFrame(frame));
    const media = chunks.map((chunk) => (chunk ? new TextDecoder().decode(chunk) : '')).join('');
    const reader = new TvScreenFrameReader();
    const messages = mine.flatMap(({ frame }): TvControlMessage[] => {
      const message = reader.read(JSON.parse(JSON.stringify(frame)));
      return message ? [message] : [];
    });
    const songData = messages.find((m) => m.type === 'PLAY_SONG')?.payload as { songData: object };
    return { text: JSON.stringify(messages), media, songData: songData?.songData, messages };
  };

  beforeEach(() => {
    storage.set(STORAGE_KEYS.HELPER_URL, `${SERVER}/`);
    storage.set(STORAGE_KEYS.HELPER_TOKEN, KEY);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    storage.remove(STORAGE_KEYS.HELPER_URL);
    storage.remove(STORAGE_KEYS.HELPER_TOKEN);
  });

  it.each([null, 'A'.repeat(22)])(
    'a screen without the pass gets the files and no key (pass: %s)',
    async (pass) => {
      serve('MEDIA');
      tvSends('TV_READY', 'tv2', pass);
      await play();
      const { text, media, songData, messages } = got('tv2');
      expect(messages.map((m) => m.type)).toEqual(
        expect.arrayContaining(['MEDIA_START', 'MEDIA_END', 'PLAY_SONG']),
      );
      expect(text).not.toContain(KEY);
      expect(text).not.toContain('MEDIA1');
      expect(songData).toEqual({ id: 's', title: 'Song', artist: 'Artist' });
      expect(media).toContain('mix.mp3');
      expect(media).toContain('clip.mp4');
    },
  );

  it('the invited TV gets URLs with a key for media only', async () => {
    serve('MEDIA');
    tvSends('TV_READY');
    await play();
    const { text, songData, messages } = got('tv');
    expect(messages.map((m) => m.type)).not.toContain('MEDIA_START');
    expect(text).not.toContain(KEY);
    const url = (file: string) => `${SERVER}/media?path=${file}&v=1&token=MEDIA1`;
    expect(songData).toMatchObject({
      audio: url('mix.mp3'),
      video: url('clip.mp4'),
      cover: url('cover.jpg'),
      scores: [{ file: 'a.mxl', url: url('a.mxl') }],
    });
  });

  it('gets the files when the server has no such keys', async () => {
    serve(null);
    tvSends('TV_READY');
    await play();
    const { text, media, messages } = got('tv');
    expect(messages.map((m) => m.type)).toContain('MEDIA_END');
    expect(text).not.toContain(KEY);
    expect(media).toContain('mix.mp3');
  });

  it('two screens that join during the song both get it, each in its form', async () => {
    serve('MEDIA');
    tvSends('TV_READY');
    await play();
    await act(async () => {
      tvSends('TV_READY', 'tv2');
      tvSends('TV_READY', 'tv3', null);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const invited = got('tv2');
    const other = got('tv3');
    expect(invited.songData).toMatchObject({ audio: expect.stringContaining('token=MEDIA') });
    expect(other.songData).toEqual({ id: 's', title: 'Song', artist: 'Artist' });
    expect(other.media).toContain('mix.mp3');
    expect(invited.text + other.text).not.toContain(KEY);
  });
});
