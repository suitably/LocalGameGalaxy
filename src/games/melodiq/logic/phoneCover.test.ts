import { describe, expect, it, vi } from 'vitest';
import type { SongMeta } from '../db';
import type { QueueItem } from '../hooks/queueContext';
import { hostQueueActionForPhones } from './queueRoom';
import {
  cachedPhoneThumbnail,
  needsPhoneThumbnail,
  phoneCoverOf,
  phoneThumbnailFromUrl,
  withPhoneCover,
} from './phoneCover';

const DATA = 'data:image/jpeg;base64,AAAA';
const COMPANION = 'http://localhost:3000/media?path=%2Fsongs%2Fa%2Fcover.jpg&token=t';

describe('phoneCoverOf (#1025)', () => {
  it('prefers the data thumbnail over a host-only blob URL', () => {
    expect(phoneCoverOf({ cover: 'blob:http://host/123', coverThumbnail: DATA })).toBe(DATA);
  });

  it('never sends a blob or host-relative URL', () => {
    expect(phoneCoverOf({ cover: 'blob:http://host/123' })).toBeUndefined();
    expect(phoneCoverOf({ cover: '/media?path=x' })).toBeUndefined();
  });

  it('falls back to an absolute companion URL', () => {
    expect(phoneCoverOf({ cover: COMPANION })).toBe(COMPANION);
    expect(needsPhoneThumbnail({ cover: COMPANION })).toBe(true);
    expect(needsPhoneThumbnail({ cover: COMPANION, coverThumbnail: DATA })).toBe(false);
  });

  it('respects hasCover: false', () => {
    expect(phoneCoverOf({ cover: COMPANION, hasCover: false })).toBeUndefined();
  });
});

describe('withPhoneCover', () => {
  it('replaces the cover fields and keeps the rest', () => {
    const song = { id: 's1', title: 'T', cover: 'blob:http://host/1', coverThumbnail: DATA };
    expect(withPhoneCover(song)).toEqual({ ...song, cover: DATA, hasCover: true });
  });

  it('uses a thumbnail made on the host', () => {
    const song = { id: 's2', cover: COMPANION };
    expect(withPhoneCover(song, DATA).cover).toBe(DATA);
  });

  it('drops a cover the phone cannot load', () => {
    const out = withPhoneCover<{ id: string; cover?: string; hasCover?: boolean }>({
      id: 's3',
      cover: 'blob:http://host/1',
    });
    expect(out.cover).toBeUndefined();
    expect(out.hasCover).toBe(false);
  });
});

describe('phoneThumbnailFromUrl', () => {
  it('loads a cover URL once and caches the thumbnail', async () => {
    const load = vi.fn(async () => new Blob(['x']));
    const make = vi.fn(async () => DATA);
    const url = `${COMPANION}&n=1`;
    expect(cachedPhoneThumbnail(url)).toBeUndefined();
    await expect(phoneThumbnailFromUrl(url, make, load)).resolves.toBe(DATA);
    await expect(phoneThumbnailFromUrl(url, make, load)).resolves.toBe(DATA);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cachedPhoneThumbnail(url)).toBe(DATA);
  });

  it('resolves to undefined when the cover cannot be loaded', async () => {
    const url = `${COMPANION}&n=2`;
    const load = vi.fn(async () => {
      throw new Error('offline');
    });
    await expect(phoneThumbnailFromUrl(url, vi.fn(), load)).resolves.toBeUndefined();
    expect(cachedPhoneThumbnail(url)).toBeUndefined();
  });
});

describe('hostQueueActionForPhones', () => {
  it('sends phones covers they can display, never blob URLs', () => {
    const song = {
      id: 's1',
      title: 'T',
      artist: 'A',
      cover: 'blob:http://host/1',
      coverThumbnail: DATA,
    } as SongMeta;
    const item: QueueItem = { id: 'q1', song, addedAt: 1 };
    const nowPlaying: SongMeta = {
      ...song,
      cover: 'blob:http://host/2',
      coverThumbnail: undefined,
    };
    const action = hostQueueActionForPhones([item], nowPlaying);
    expect(action.queue[0].song.cover).toBe(DATA);
    expect(action.nowPlaying?.cover).toBeUndefined();
    expect(song.cover).toBe('blob:http://host/1');
  });
});
