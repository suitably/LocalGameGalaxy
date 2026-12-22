// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRoomSnapshot, saveRoomSnapshot } from '../../../modules/room-game';
import type { SongMeta } from '../db';
import { QUEUE_CARRY_SLOT, QUEUE_CARRY_TAG } from '../logic/queueCarry';
import { QueueCarryOffer } from './QueueCarryOffer';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const append = vi.fn();
let library: SongMeta[] = [];
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => ({ partyId: 'ABCD' }) }));
vi.mock('../hooks/useSongsCore', () => ({
  useSongs: () => ({ songs: library, isLoading: false }),
}));
vi.mock('../hooks/queueContext', () => ({
  useQueue: () => ({ appendCarriedItems: append }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() }),
}));

const song = (id: string): SongMeta => ({ id, title: `Title ${id}`, artist: 'Band' });
const stored = () =>
  loadRoomSnapshot<{ queue: { id: string }[] }>(
    'ABCD',
    'melodiq-queue_ABCD',
    QUEUE_CARRY_TAG,
    QUEUE_CARRY_SLOT as never,
  )?.state.queue.map((item) => item.id);

beforeEach(() => {
  append.mockClear();
  saveRoomSnapshot(
    'ABCD',
    'melodiq-queue_ABCD',
    QUEUE_CARRY_TAG,
    {
      rev: 1,
      state: {
        at: Date.now(),
        nowPlaying: null,
        queue: ['1', '2'].map((id) => ({ id: `q${id}`, song: song(id), addedAt: 1 })),
      },
    },
    QUEUE_CARRY_SLOT,
  );
});

const take = () =>
  act(() => {
    const buttons = [...document.querySelectorAll('button')];
    buttons.find((b) => b.textContent === 'take')?.click();
  });

describe('QueueCarryOffer', () => {
  it('names the missing songs and keeps them until the library has them', () => {
    library = [song('1')];
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root.render(<QueueCarryOffer />));
    expect(document.body.textContent).toContain('Band – Title 2');

    take();
    expect(append.mock.calls[0][0].map((i: { id: string }) => i.id)).toEqual(['q1']);
    expect(stored()).toEqual(['q2']);

    // e.g. the local folder is open now
    library = [song('1'), song('2')];
    act(() => root.render(<QueueCarryOffer />));
    take();
    expect(append.mock.calls[1][0].map((i: { id: string }) => i.id)).toEqual(['q2']);
    expect(stored()).toBeUndefined();
    act(() => root.unmount());
  });

  it('keeps the copy on Escape and asks again when more songs are loaded', () => {
    library = [song('9')];
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root.render(<QueueCarryOffer />));
    act(() => {
      document
        .querySelector('[role="dialog"]')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(stored()).toEqual(['q1', 'q2']);
    expect(append).not.toHaveBeenCalled();

    library = [song('9'), song('1'), song('2')];
    act(() => root.render(<QueueCarryOffer />));
    take();
    expect(append.mock.calls[0][0].map((i: { id: string }) => i.id)).toEqual(['q1', 'q2']);
    act(() => root.unmount());
  });
});
