import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { silentServer, slowServer } from '../../../lib/companion/testing/silentServer';
import type { SongMeta } from '../db';
import type { QueueItem } from '../hooks/queueContext';
import { hostQueueActionForPhones } from './queueRoom';
import {
  cachedPhoneThumbnail,
  phoneCoverOf,
  phoneThumbnailFromUrl,
  thumbnailSourceOf,
  withPhoneCover,
} from './phoneCover';

const DATA = 'data:image/jpeg;base64,AAAA';
const COMPANION = 'http://localhost:3000/media?path=%2Fsongs%2Fa%2Fcover.jpg&token=t';
const PUBLIC = 'https://example.com/cover.jpg';

describe('phoneCoverOf (#1025)', () => {
  it('prefers the data thumbnail over a host-only blob URL', () => {
    expect(phoneCoverOf({ cover: 'blob:http://host/123', coverThumbnail: DATA })).toBe(DATA);
  });

  it('never sends a blob or host-relative URL', () => {
    expect(phoneCoverOf({ cover: 'blob:http://host/123' })).toBeUndefined();
    expect(phoneCoverOf({ cover: '/media?path=x' })).toBeUndefined();
  });

  it("keeps a companion URL with the host's key on the host, to make a thumbnail (#1735)", () => {
    expect(phoneCoverOf({ cover: COMPANION })).toBeUndefined();
    expect(thumbnailSourceOf({ cover: COMPANION })).toBe(COMPANION);
    expect(thumbnailSourceOf({ cover: COMPANION, coverThumbnail: DATA })).toBeUndefined();
  });

  it('falls back to a public URL', () => {
    expect(phoneCoverOf({ cover: PUBLIC })).toBe(PUBLIC);
    expect(thumbnailSourceOf({ cover: PUBLIC })).toBe(PUBLIC);
  });

  it('respects hasCover: false', () => {
    expect(phoneCoverOf({ cover: PUBLIC, hasCover: false })).toBeUndefined();
    expect(thumbnailSourceOf({ cover: PUBLIC, hasCover: false })).toBeUndefined();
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

describe('covers from a server that stays silent (#2307)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks again for a cover that got no answer', async () => {
    const url = `${COMPANION}&n=3`;
    vi.stubGlobal('fetch', silentServer());
    const first = phoneThumbnailFromUrl(url, async () => DATA);
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS);
    await expect(first).resolves.toBeUndefined();

    vi.stubGlobal('fetch', slowServer(10));
    const second = phoneThumbnailFromUrl(url, async () => DATA);
    await vi.advanceTimersByTimeAsync(10);
    await expect(second).resolves.toBe(DATA);
  });

  it('loads the covers of a whole screen over a slow connection', async () => {
    vi.stubGlobal('fetch', slowServer(SILENCE_LIMIT_MS * 0.6));
    const covers = Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        phoneThumbnailFromUrl(`${COMPANION}&slow=${i}`, async () => DATA),
      ),
    );
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS * 3);
    expect(await covers).toEqual(Array(12).fill(DATA));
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

  it("leaves out every media URL with the host's key (#1735)", () => {
    const song = {
      id: 's1',
      title: 'T',
      artist: 'A',
      hasCover: true,
      cover: COMPANION,
      video: COMPANION,
      audio: COMPANION,
      originalAudio: COMPANION,
      instrumentalAudio: COMPANION,
      vocalsAudio: COMPANION,
      scores: [{ file: 'a.mxl', url: '/media?path=a.mxl&token=t', hasMarks: false }],
    } as SongMeta;
    const action = hostQueueActionForPhones([{ id: 'q1', song, addedAt: 1 }], song);
    expect(JSON.stringify(action)).not.toContain('token=');
    expect(action.nowPlaying).toMatchObject({ id: 's1', title: 'T', hasCover: true });
    expect(song.audio).toBe(COMPANION);
  });
});
