// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SongMeta } from '../db';
import type { TvControlMessage } from '../logic/syncChannels';
import { encodeTvScreenFrames, TvScreenFrameReader } from '../logic/tvScreen';
import { useTvScreenClients } from './useTvScreenClients';

type Screen = { peerId: string; deviceId: string };

const net = vi.hoisted(() => ({
  listeners: new Set<(peerId: string, raw: unknown) => void>(),
  wire: [] as { peerId: string; frame: unknown }[],
  screens: [] as { peerId: string; deviceId: string }[],
}));
const manager = vi.hoisted(() => ({
  on: (_type: string, listener: (peerId: string, raw: unknown) => void) => {
    net.listeners.add(listener);
    return () => net.listeners.delete(listener);
  },
  getConnectedPeers: () => net.screens,
  sendToPeer: (peerId: string, frame: unknown) => net.wire.push({ peerId, frame }),
}));
vi.mock('../audio/webRTCContextCore', () => ({
  useWebRTC: () => ({ manager, screenPeers: net.screens }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const seen = {} as { clients: ReturnType<typeof useTvScreenClients> };
const ignore = () => {};
function Host() {
  const clients = useTvScreenClients(ignore);
  useEffect(() => void Object.assign(seen, { clients }));
  return null;
}

let root: Root;
const render = () => act(async () => root.render(<Host />));
const connected = (...peerIds: string[]) => {
  net.screens = peerIds.map((peerId): Screen => ({ peerId, deviceId: `screen-${peerId}` }));
  return render();
};
const announces = (peerId: string) =>
  act(async () => {
    const [frame] = encodeTvScreenFrames({ type: 'TV_READY', payload: {} }, 'x');
    for (const listener of [...net.listeners]) listener(peerId, frame);
  });
const hostSends = (message: TvControlMessage) => act(async () => void seen.clients.send(message));
/** The message types a screen got since the last call. */
const received = (peerId: string): string[] => {
  const reader = new TvScreenFrameReader();
  const mine = net.wire.splice(0).filter((sent) => sent.peerId === peerId);
  return mine.flatMap(({ frame }) => reader.read(frame)?.type ?? []);
};

const song: SongMeta = { id: 's', title: 'Song', artist: 'Artist' };
const hostPlays = async () => {
  await act(async () => void (await seen.clients.sendSongMedia(song)));
  await hostSends({ type: 'PLAY_SONG', payload: { songId: song.id, songData: song } });
};

beforeEach(() => {
  net.wire.length = 0;
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(async () => root.unmount()));

it.each([
  ['STOP_SONG', { type: 'STOP_SONG' }],
  ['NEXT with an empty queue', { type: 'REMOTE_COMMAND', payload: { command: 'NEXT' } }],
])('stops the song a screen missed the end of (%s, #1470)', async (_name, end) => {
  await connected('tv', 'other');
  await announces('tv');
  await announces('other');
  received('tv');
  await hostPlays();
  expect(received('tv')).toEqual(['PLAY_SONG']);

  await connected('other');
  await hostSends(end);
  expect(received('tv')).toEqual([]);

  await connected('tv', 'other');
  await announces('tv');
  expect(received('tv')).toEqual(['STOP_SONG']);
});

it('gives a screen that returns during the song the song, not a stop', async () => {
  await connected('tv', 'other');
  await announces('tv');
  await announces('other');
  await hostPlays();
  await connected('other');
  received('tv');

  await connected('tv', 'other');
  await announces('tv');
  await render(); // the song follows its (here: no) local files
  expect(received('tv')).toEqual(['PLAY_SONG']);
});
