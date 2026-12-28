// @vitest-environment happy-dom
import React, { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deliverPhoneHostResponse,
  setPhoneHostConnected,
  setPhoneHostSender,
  type PhoneApiRequest,
} from '../../../lib/companion/phoneHostLink';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { Song } from '../db';
import { callClientSessionSync } from '../logic/playbackActions';
import { useClientSessionSync } from './useClientSessionSync';
import { SongsProvider } from './useSongs';
import { useSongs, type UseSongsResult } from './useSongsCore';

vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: React.ReactNode }) => children,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};
let phone: UseSongsResult & { selectedSong: Song | null };
function Phone() {
  const songs = useSongs();
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);
  useClientSessionSync({
    isClient: true,
    songs: songs.songs,
    selectedSong,
    getSongById: songs.getSongById,
    setSelectedSong,
    setCurrentView: noop,
    setActiveParticipants: noop,
  });
  useEffect(() => {
    phone = { ...songs, selectedSong };
  });
  return null;
}

let requests: PhoneApiRequest[] = [];
let cleanup = noop;
const song = (id: string) => ({ id, title: `Title ${id}`, artist: 'A', hasTxt: true });
const answer = (index: number, ids: string[]) =>
  act(async () =>
    deliverPhoneHostResponse({ reqId: requests[index].reqId, status: 200, data: ids.map(song) }),
  );
const connect = (value: boolean) => act(async () => setPhoneHostConnected(value));
const listed = () => phone.songs.map((s) => s.id);

async function openPhone() {
  requests = [];
  window.history.replaceState({}, '', '/games/melodiq?role=client&party=ABCD');
  setPhoneHostConnected(true);
  const clearSender = setPhoneHostSender((request) => requests.push(request));
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <SongsProvider>
        <Phone />
      </SongsProvider>,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    clearSender();
    setPhoneHostConnected(false);
  };
}

beforeEach(async () => {
  vi.useFakeTimers();
  storage.remove(STORAGE_KEYS.MELODIQ_PHONE_META_CACHE);
  await openPhone();
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.useRealTimers();
});

describe('song list of a phone that reconnected (#1301)', () => {
  it('survives the time limit of the request from before the drop', async () => {
    expect(requests).toHaveLength(1);
    await connect(false);
    await connect(true);
    expect(requests).toHaveLength(2);
    await answer(1, ['s1']);
    expect(listed()).toEqual(['s1']);

    await act(async () => vi.advanceTimersByTimeAsync(61_000));

    expect(listed()).toEqual(['s1']);
    expect(phone.hasConnectionError).toBe(false);
  });

  it('ignores the older list when it arrives last', async () => {
    void act(() => void phone.refreshSongs());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(requests).toHaveLength(2);
    await answer(1, ['s1', 'new']);
    await answer(0, ['s1']);
    expect(listed()).toEqual(['s1', 'new']);
  });

  it('keeps the list when the connection drops during a refresh', async () => {
    await answer(0, ['s1']);
    void act(() => void phone.refreshSongs());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    await connect(false);
    expect(listed()).toEqual(['s1']);
    expect(phone.hasConnectionError).toBe(true);

    await connect(true);
    await answer(2, ['s1', 'new']);
    expect(listed()).toEqual(['s1', 'new']);
    expect(phone.hasConnectionError).toBe(false);
  });

  it('keeps the stored list when the connection drops during the first load', async () => {
    await answer(0, ['s1']);
    cleanup();
    await openPhone();
    expect(listed()).toEqual(['s1']);
    await connect(false);
    expect(listed()).toEqual(['s1']);
  });
});

it("a phone gets the host's song with its lyrics when the link drops while it asks (#1301)", async () => {
  await answer(0, ['s1']);
  await act(async () => callClientSessionSync({ activeSong: { id: 's1', title: 'Title s1' } }));
  expect(requests[1].path).toBe('/api/songs/s1');
  await connect(false);
  expect(phone.selectedSong).toBeNull();

  await connect(true);
  const list = requests.findIndex((r, i) => i > 1 && r.path.startsWith('/api/songs?'));
  await answer(list, ['s1']);
  const { reqId, path } = requests[requests.length - 1];
  expect(path).toBe('/api/songs/s1');
  const full = { ...song('s1'), txtContent: '#TITLE:s1' };
  await act(async () => deliverPhoneHostResponse({ reqId, status: 200, data: full }));
  expect(phone.selectedSong?.txtContent).toBe('#TITLE:s1');
});

it("a phone shows what the host sent when the host's server has no details (#2209)", async () => {
  await answer(0, ['s1']);
  await act(async () => callClientSessionSync({ activeSong: { id: 's1', title: 'Title s1' } }));
  const { reqId } = requests[1];
  await act(async () => deliverPhoneHostResponse({ reqId, status: 500, error: 'down' }));
  expect(phone.selectedSong).toMatchObject({ id: 's1', title: 'Title s1' });
});
