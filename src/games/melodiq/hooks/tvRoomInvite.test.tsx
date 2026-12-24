// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { openRoomForGame, universalPartyManager } from '../../../modules/party';
import { getRoomKey } from '../../../modules/sync/roomKeys';
import type { SongMeta } from '../db';
import { ensureScreenPass } from '../logic/screenPass';
import { ScoreBoardQrCode } from '../gameplay/ScoreBoardQrCode';
import type { TvControlMessage } from '../logic/syncChannels';
import {
  encodeTvScreenFrames,
  mergeHostSessionInfo,
  TvScreenFrameReader,
  type TvScreenSession,
} from '../logic/tvScreen';
import { TvScreenSessionContext } from './tvScreenSessionContext';
import { useTVMode } from './useTVMode';

// The TV's QR code should lead into the party room (#1278). Replaced: the brokers, the data
// channel, the room listener's join data and the drawing of the QR code.
vi.mock(
  'mqtt',
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./settingsContextCore', () => ({
  useMelodiqSettings: () => ({ settings: { showScoreboardQrCode: true } }),
}));

const net = vi.hoisted(() => {
  const listeners = new Set<(peerId: string, raw: unknown) => void>();
  const wire: { peerId: string; frame: unknown }[] = [];
  const screens = ['tv', 'tv2'].map((peerId) => ({ peerId, deviceId: `screen-${peerId}` }));
  const manager = {
    on: (_type: string, listener: (peerId: string, raw: unknown) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getConnectedPeers: () => screens,
    sendToPeer: (peerId: string, frame: unknown) => wire.push({ peerId, frame }),
  };
  const webRtc = {
    manager,
    partyId: 'MYROOM',
    activeTrackerUrls: ['wss://tracker.example'],
    screenPeers: screens,
  };
  return { listeners, wire, webRtc, join: null as object | null, askedFor: [] as string[] };
});
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => net.webRtc }));
vi.mock('../../../components/connection/useLobbyDirectJoin', () => ({
  useLobbyDirectJoin: (partyId: string) => {
    net.askedFor.push(partyId);
    return partyId ? net.join : null;
  },
}));
const drawn = vi.hoisted(() => [] as string[]);
vi.mock('qrcode', () => ({
  default: { toDataURL: async (url: string) => (drawn.push(url), 'data:image/png;base64,') },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const seen = {} as { navigate: NavigateFunction; tv: ReturnType<typeof useTVMode> };
function Host() {
  const navigate = useNavigate();
  const { partyId, activeTrackerUrls } = net.webRtc;
  const tv = useTVMode({ partyId, activeTrackerUrls });
  useEffect(() => void Object.assign(seen, { navigate, tv }));
  return null;
}

let root: Root;
const tvSends = (type: string, peerId = 'tv', pass: string | null = ensureScreenPass()) =>
  act(() => {
    const [frame] = encodeTvScreenFrames({ type, payload: { pass } }, 'x');
    for (const listener of [...net.listeners]) listener(peerId, frame);
  });
/** The messages the TV got since the last call. */
const received = (peerId = 'tv'): TvControlMessage[] => {
  const reader = new TvScreenFrameReader();
  const mine = net.wire.splice(0).filter((sent) => sent.peerId === peerId);
  return mine.flatMap(({ frame }) => {
    const message = reader.read(JSON.parse(JSON.stringify(frame)));
    return message ? [message] : [];
  });
};
/** The TV's session after `messages`. */
const sessionAfter = (prev: TvScreenSession, messages = received()): TvScreenSession =>
  messages.reduce((session, { type, payload }) => {
    if (type === 'HOST_SESSION_INFO') return mergeHostSessionInfo(session, payload);
    const again = type === 'PLAY_SONG' && (payload as { sessionInfo?: unknown }).sessionInfo;
    return again ? mergeHostSessionInfo(session, again) : session;
  }, prev);
const openRoom = () =>
  act(() => {
    const code = openRoomForGame('melodiq');
    void seen.navigate(`/games/melodiq?room=${code}`, { replace: true });
  });
const NEW_SCREEN: TvScreenSession = {
  partyId: 'MYROOM',
  activeTrackerUrls: [],
  baseUrl: 'https://tv.example',
  roomUrl: null,
};

beforeEach(() => {
  storage.set(STORAGE_KEYS.HOST_ROOM_CODE, 'MYROOM');
  net.wire.length = 0;
  net.join = null;
  net.askedFor.length = 0;
  drawn.length = 0;
  root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/games/melodiq']}>
        <Host />
      </MemoryRouter>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  universalPartyManager.leaveParty('MYROOM');
});

describe('the party room invite on a TV (#1278)', () => {
  it('reaches a connected TV as soon as the room is opened', () => {
    tvSends('TV_READY');
    const before = sessionAfter(NEW_SCREEN);
    expect(before.activeTrackerUrls).toEqual(['wss://tracker.example']);
    expect(before.roomUrl).toBeNull();

    openRoom();
    const key = getRoomKey('MYROOM');
    expect(key).not.toBeNull();
    expect(sessionAfter(before).roomUrl).toContain(`/party#/party?room=MYROOM&key=${key}`);
  });

  it('carries the join data of the room listener, asked for only with a TV', () => {
    net.join = { addresses: ['192.168.0.2'], port: 4000, certHash: 'A'.repeat(43) };
    openRoom();
    expect(net.askedFor.filter(Boolean)).toEqual([]);
    tvSends('TV_READY');
    expect(sessionAfter(NEW_SCREEN).roomUrl).toContain(`&wd=192.168.0.2:4000:${'A'.repeat(43)}`);
  });

  it('is also what a second TV has that joins during a song from before the room', async () => {
    tvSends('TV_READY');
    const song: SongMeta = { id: 's', title: 'Song', artist: 'Artist' };
    await act(async () => void (await seen.tv.playSongOnTV('s', song)));
    openRoom();
    received();

    tvSends('TV_READY', 'tv2');
    await act(async () => {}); // the song follows the session info
    const messages = received('tv2');
    expect(messages.map((m) => m.type)).toContain('PLAY_SONG');
    expect(sessionAfter(NEW_SCREEN, messages).roomUrl).toContain('/party#/party?room=MYROOM&key=');
  });

  it.each([null, 'A'.repeat(22)])(
    'never reaches a screen that knows only the party code (pass: %s)',
    async (pass) => {
      tvSends('TV_READY');
      tvSends('TV_READY', 'tv2', pass);
      openRoom();
      const song: SongMeta = { id: 's', title: 'Song', artist: 'Artist' };
      await act(async () => void (await seen.tv.playSongOnTV('s', song)));
      tvSends('TV_READY', 'tv2', pass);

      const key = getRoomKey('MYROOM')!;
      const sentTo = (peerId: string) =>
        JSON.stringify(net.wire.filter((sent) => sent.peerId === peerId));
      expect(sentTo('tv')).toContain(key);
      expect(sentTo('tv2')).toContain('PLAY_SONG');
      expect(sentTo('tv2')).not.toContain(key);
      expect(sessionAfter(NEW_SCREEN, received('tv2'))).toMatchObject({
        activeTrackerUrls: ['wss://tracker.example'],
        roomUrl: null,
      });
    },
  );

  it('leaves a TV the host disconnects, which hears of no closed room any more', () => {
    tvSends('TV_READY');
    openRoom();
    const invited = sessionAfter(NEW_SCREEN);
    expect(invited.roomUrl).not.toBeNull();
    act(() => seen.tv.disconnectTV());
    expect(sessionAfter(invited).roomUrl).toBeNull();
  });

  it('is what the TV draws, else the direct link; the TV stores neither', async () => {
    const draw = async (screen: TvScreenSession) => {
      const page = createRoot(document.createElement('div'));
      await act(async () =>
        page.render(
          <MemoryRouter>
            <TvScreenSessionContext.Provider value={screen}>
              <ScoreBoardQrCode />
            </TvScreenSessionContext.Provider>
          </MemoryRouter>,
        ),
      );
      act(() => page.unmount());
    };
    await draw(NEW_SCREEN);
    const roomUrl = 'https://host.example/party#/party?room=MYROOM&key=SECRET';
    await draw({ ...NEW_SCREEN, roomUrl });
    expect(drawn).toEqual(['https://tv.example/games/melodiq?role=client&party=MYROOM', roomUrl]);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain('SECRET');
  });
});
