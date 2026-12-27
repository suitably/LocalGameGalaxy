// @vitest-environment happy-dom
import { act, StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import type { Song } from '../../db';
import type { MelodiqParticipant } from '../../types';
import type { SessionRole } from '../logic/sessionRole';
import { useSessionPlayers } from './useSessionPlayers';

const mics = vi.hoisted(() => [] as { isOpen: boolean; starts: number }[]);

vi.mock('../../audio/MicrophoneManager', () => ({
  MicrophoneManager: class {
    isOpen = false;
    starts = 0;
    constructor() {
      mics.push(this);
    }
    start = async () => {
      this.isOpen = true;
      this.starts++;
    };
    stop = async () => {
      this.isOpen = false;
    };
  },
}));
vi.mock('./usePeerSessionMessages', () => ({ usePeerSessionMessages: () => {} }));
vi.mock('./useHostSessionBroadcasts', () => ({ useBroadcastSongInfo: () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type SessionPlayersProps = Parameters<typeof useSessionPlayers>[0];

const singer = (id: string): MelodiqParticipant => ({
  deviceId: id,
  profileId: id,
  volume: 1,
  muted: false,
});
const role: SessionRole = { kind: 'host', hasTv: false };
const noPeers: never[] = [];
const noRef = { current: null };
const onSingers = vi.fn<(ids: string[]) => void>();

function Session({ override }: { override: MelodiqParticipant[] }) {
  // Only what the roster needs; the rest belongs to the phone messages, replaced above
  const props: Partial<SessionPlayersProps> = {
    manager: null,
    activePeers: noPeers,
    parsedSong: null,
    song: { id: 'song' } as Song,
    switchTrack: () => {},
    onExit: () => {},
    audioRef: noRef,
    activeSessionOverride: override,
    role,
  };
  const { players } = useSessionPlayers(props as SessionPlayersProps);
  useEffect(() => onSingers(players.map((p) => p.config.id)), [players]);
  return null;
}

beforeEach(() => {
  mics.length = 0;
  storage.setJson(STORAGE_KEYS.PROFILES, [
    { id: 'a', name: 'Ada', hue: 10 },
    { id: 'b', name: 'Bo', hue: 20 },
  ]);
  storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, ['mic-1', 'mic-2']);
});
afterEach(() => {
  storage.remove(STORAGE_KEYS.PROFILES);
  storage.remove(STORAGE_KEYS.MELODIQ_MIC_SLOTS);
});

it('opens one microphone for a singer added mid-song and closes every one (StrictMode, #1471)', async () => {
  const root = createRoot(document.createElement('div'));
  const show = (override: MelodiqParticipant[]) =>
    act(async () =>
      root.render(
        <StrictMode>
          <Session override={override} />
        </StrictMode>,
      ),
    );

  await show([singer('a')]);
  const before = mics.length;
  await show([singer('a'), singer('b')]);
  expect(onSingers).toHaveBeenLastCalledWith(['a', 'b']);
  expect(mics.length - before).toBe(1);
  expect(mics.at(-1)).toMatchObject({ isOpen: true, starts: 1 });
  expect(mics.filter((mic) => mic.isOpen)).toHaveLength(2);

  await show([singer('b')]);
  expect(onSingers).toHaveBeenLastCalledWith(['b']);
  expect(mics.filter((mic) => mic.isOpen)).toHaveLength(1);

  await act(async () => root.unmount());
  expect(mics.filter((mic) => mic.isOpen)).toEqual([]);
});
