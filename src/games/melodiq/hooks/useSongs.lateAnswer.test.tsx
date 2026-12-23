// @vitest-environment happy-dom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deliverPhoneHostResponse,
  setPhoneHostConnected,
  setPhoneHostSender,
  type PhoneApiRequest,
} from '../../../lib/companion/phoneHostLink';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { SongsProvider } from './useSongs';
import { useSongs, type UseSongsResult } from './useSongsCore';

vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: React.ReactNode }) => children,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let phone: UseSongsResult;
function Phone() {
  const songs = useSongs();
  useEffect(() => {
    phone = songs;
  });
  return null;
}

let requests: PhoneApiRequest[] = [];
let cleanup = () => {};
const song = (id: string) => ({ id, title: `Title ${id}`, artist: 'A', hasTxt: true });
const answer = (index: number, ids: string[]) =>
  act(async () =>
    deliverPhoneHostResponse({ reqId: requests[index].reqId, status: 200, data: ids.map(song) }),
  );
const connect = (value: boolean) => act(async () => setPhoneHostConnected(value));
const listed = () => phone.songs.map((s) => s.id);

beforeEach(async () => {
  vi.useFakeTimers();
  requests = [];
  storage.remove(STORAGE_KEYS.MELODIQ_PHONE_META_CACHE);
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
});
