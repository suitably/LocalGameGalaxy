import { describe, expect, it } from 'vitest';
import {
  buildMelodiqScreenRoute,
  encodeTvScreenFrames,
  mergeHostSessionInfo,
  tvScreenSessionFromUrl,
  encodeTvScreenMediaFrame,
  parseMelodiqScreenRoute,
  readTvScreenMediaFrame,
  TV_SCREEN_MEDIA_CHUNK_BYTES,
  TvScreenFrameReader,
} from './tvScreen';
import { decodeTvChunk, encodeTvChunk } from './tvMediaTransfer';

const paramsOf = (route: string) => new URLSearchParams(route.slice(route.indexOf('?')));

describe('Melodiq screen route', () => {
  it('carries the party and the trackers', () => {
    const route = buildMelodiqScreenRoute('ABCD', ['wss://t1.example', 'wss://t2.example']);
    expect(route.startsWith('/games/melodiq/tv?')).toBe(true);
    const params = paramsOf(route);
    expect(params.get('role')).toBe('screen');
    expect(params.get('party')).toBe('ABCD');
    expect(params.getAll('tracker')).toEqual(['wss://t1.example', 'wss://t2.example']);
  });

  it("gives a loopback tracker the host's network name", () => {
    const trackers = ['ws://localhost:8000', 'wss://t.example'];
    const lan = buildMelodiqScreenRoute('A', trackers, 'http://192.168.1.5:5173');
    expect(paramsOf(lan).getAll('tracker')).toEqual(['ws://192.168.1.5:8000', 'wss://t.example']);
    // A loopback screen URL opens on this machine only: the tracker stays
    const local = buildMelodiqScreenRoute('A', trackers, 'http://localhost:5173');
    expect(paramsOf(local).getAll('tracker')).toEqual(trackers);
    expect(
      paramsOf(buildMelodiqScreenRoute('A', ['nonsense'], 'http://h')).getAll('tracker'),
    ).toEqual([]);
  });

  it('parses back only screen routes with a party', () => {
    expect(parseMelodiqScreenRoute(paramsOf(buildMelodiqScreenRoute('abcd', [])))).toEqual({
      partyId: 'ABCD',
    });
    expect(parseMelodiqScreenRoute(new URLSearchParams('party=ABCD'))).toBeNull();
    expect(parseMelodiqScreenRoute(new URLSearchParams('role=screen'))).toBeNull();
  });
});

describe('TV screen frames', () => {
  it('sends a small message in one frame', () => {
    const frames = encodeTvScreenFrames({ type: 'STOP_SONG' }, 'm1');
    expect(frames).toEqual([{ type: 'melodiq.tv', message: { type: 'STOP_SONG' } }]);
    expect(new TvScreenFrameReader().read(frames[0])).toEqual({
      type: 'STOP_SONG',
      payload: undefined,
    });
  });

  it('chunks a large message and reassembles it in any order', () => {
    const message = { type: 'PLAY_SONG', payload: { songData: { txtContent: 'x'.repeat(100) } } };
    const frames = encodeTvScreenFrames(message, 'm2', 30);
    expect(frames.length).toBeGreaterThan(3);
    const reader = new TvScreenFrameReader();
    const [first, ...rest] = frames;
    expect(rest.reverse().map((f) => reader.read(f))).toEqual(rest.map(() => null));
    expect(reader.read(first)).toEqual(message);
  });

  it('ignores other wire messages and broken frames', () => {
    const reader = new TvScreenFrameReader();
    expect(reader.read({ type: 'roster.update', roster: [] })).toBeNull();
    expect(reader.read({ type: 'melodiq.tv', message: { payload: 1 } })).toBeNull();
    expect(reader.read({ type: 'melodiq.tv', id: 'x', index: 2, total: 2, chunk: '' })).toBeNull();
    expect(reader.read({ type: 'melodiq.tv', id: 'x', index: 0, total: 1, chunk: '{' })).toBeNull();
    expect(reader.read(null)).toBeNull();
  });
});

describe('TV screen media frames', () => {
  it('round-trips a binary chunk', () => {
    const bytes = new Uint8Array(TV_SCREEN_MEDIA_CHUNK_BYTES).map((_, index) => index % 251);
    const frame = JSON.parse(JSON.stringify(encodeTvScreenMediaFrame(encodeTvChunk(3, 1, bytes))));
    const chunk = readTvScreenMediaFrame(frame);
    expect(chunk).not.toBeNull();
    const decoded = decodeTvChunk(chunk as ArrayBuffer);
    expect(decoded.transferId).toBe(3);
    expect(decoded.fileIndex).toBe(1);
    expect(Buffer.from(decoded.bytes).equals(Buffer.from(bytes))).toBe(true);
  });

  it('keeps a full chunk below the size of a message frame', () => {
    const chunk = encodeTvChunk(1, 0, new Uint8Array(TV_SCREEN_MEDIA_CHUNK_BYTES));
    expect(JSON.stringify(encodeTvScreenMediaFrame(chunk)).length).toBeLessThan(16000);
  });

  it('ignores other and broken messages', () => {
    expect(readTvScreenMediaFrame({ type: 'melodiq.tv', message: { type: 'PING' } })).toBeNull();
    expect(readTvScreenMediaFrame({ type: 'melodiq.tv.media', data: 42 })).toBeNull();
    expect(readTvScreenMediaFrame({ type: 'melodiq.tv.media', data: '***' })).toBeNull();
    expect(readTvScreenMediaFrame(null)).toBeNull();
  });

  it('is not read as a TV control message', () => {
    const frame = encodeTvScreenMediaFrame(encodeTvChunk(1, 0, new Uint8Array(4)));
    expect(new TvScreenFrameReader().read(frame)).toBeNull();
  });
});

describe('TV screen session', () => {
  const ORIGIN = 'http://tv.local:5173';

  it('takes party and trackers from a screen route, the base from the page origin', () => {
    const route = buildMelodiqScreenRoute('abc123', ['wss://a.example', 'wss://b.example']);
    expect(tvScreenSessionFromUrl(paramsOf(route), ORIGIN)).toEqual({
      partyId: 'ABC123',
      activeTrackerUrls: ['wss://a.example', 'wss://b.example'],
      baseUrl: ORIGIN,
      roomUrl: null,
    });
  });

  it('ignores an old TV window link (no role=screen) and reads an empty URL', () => {
    const params = new URLSearchParams('party=XY12&baseUrl=http%3A%2F%2Fhost%3A5173');
    expect(tvScreenSessionFromUrl(params, ORIGIN)).toEqual({
      partyId: '',
      activeTrackerUrls: [],
      baseUrl: ORIGIN,
      roomUrl: null,
    });
    expect(tvScreenSessionFromUrl(new URLSearchParams(), ORIGIN)).toEqual({
      partyId: '',
      activeTrackerUrls: [],
      baseUrl: ORIGIN,
      roomUrl: null,
    });
  });

  const start = {
    partyId: 'P1',
    activeTrackerUrls: ['wss://a.example'],
    baseUrl: ORIGIN,
    roomUrl: null,
  };

  it('applies the host session info', () => {
    expect(
      mergeHostSessionInfo(start, {
        partyId: 'P2',
        trackerUrls: ['wss://b.example'],
        baseUrl: 'http://host:5173',
      }),
    ).toEqual({
      partyId: 'P2',
      activeTrackerUrls: ['wss://b.example'],
      baseUrl: 'http://host:5173',
      roomUrl: null,
    });
  });

  it('keeps known values for missing, empty or malformed fields', () => {
    const merged = mergeHostSessionInfo(start, {
      partyId: '  ',
      trackerUrls: [42, ''],
      baseUrl: 7,
    });
    expect(merged).toBe(start);
    expect(mergeHostSessionInfo(start, null)).toBe(start);
    expect(mergeHostSessionInfo(start, 'P9')).toBe(start);
  });

  it('takes the room invite with its fragment and drops it when the host has none any more', () => {
    const roomUrl = 'https://host.example/party#/party?room=P1&key=K&wd=%5B2001:db8::1%5D:4000:H';
    const invited = mergeHostSessionInfo(start, { roomUrl });
    expect(invited).toEqual({ ...start, roomUrl });
    expect(mergeHostSessionInfo(invited, { roomUrl })).toBe(invited);
    expect(mergeHostSessionInfo(invited, { roomUrl: null })).toEqual(start);
    // A host from before #1278 does not send the field
    expect(mergeHostSessionInfo(invited, { partyId: 'P1' })).toEqual(start);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '/party#/party?room=P1', '', 42])(
    'takes no room invite that is not an http(s) link: %s',
    (roomUrl) => expect(mergeHostSessionInfo(start, { roomUrl })).toBe(start),
  );

  it('returns the same object when nothing changed', () => {
    expect(
      mergeHostSessionInfo(start, {
        partyId: 'P1',
        trackerUrls: ['wss://a.example'],
        baseUrl: ORIGIN,
      }),
    ).toBe(start);
  });
});
