/** "Add to my library" follows the download until it ends (#2282). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { songRecipe } from './playedTonight';
import { downloadPlayedSong } from './playedTonightAcquire';

const FIRST = 'https://youtu.be/aaaaaaaaaaa';
const SECOND = 'https://youtu.be/bbbbbbbbbbb';
const song = songRecipe(
  { artist: 'A', title: 'T', karaoke: false, source: { youtubeUrl: FIRST }, video: SECOND },
  { addedAt: 1, addedBy: 'a' },
);

type Answer = object | number | 'silent';

/**
 * A server that names a job after the video or USDB id it fetches. `statuses` are its answers per
 * job, a number for a refusal; the last one stays.
 */
function fakeServer(statuses: Record<string, Answer[]>, library: object[] = []) {
  const queued: string[] = [];
  const asked: string[] = [];
  const answer = (value: Answer) => {
    if (value === 'silent') throw new TypeError('Failed to fetch');
    if (typeof value !== 'number') return Response.json(value);
    return Response.json(value === 404 ? { error: 'Job not found' } : {}, { status: value });
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/usdb/search'))
        return Response.json({ songs: [{ usdbId: '7', artist: 'A', title: 'T' }] });
      if (url.includes('/api/usdb/download')) {
        const [job] = JSON.parse(init?.body as string) as {
          usdbId?: string;
          youtubeUrl?: string;
        }[];
        const id = job.usdbId ?? job.youtubeUrl!.slice(-11);
        queued.push(id);
        return Response.json({ jobIds: [id] });
      }
      if (url.includes('/api/songs')) return Response.json(library);
      const id = url.split('/status/')[1];
      asked.push(id);
      const left = statuses[id];
      return answer(left.length > 1 ? left.shift()! : left[0]);
    }),
  );
  return { queued, asked };
}

/** Runs the download to its end; the error it ended with, or null. */
async function run(item = song): Promise<unknown> {
  const end = downloadPlayedSong(item).then(
    () => null,
    (e: unknown) => e,
  );
  await vi.runAllTimersAsync();
  return end;
}

const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const failed = (error: string) => ({ status: 'error', error });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('downloadPlayedSong', () => {
  it('ends when the job is done, not when it is queued', async () => {
    const server = fakeServer({
      [A]: [{ status: 'pending' }, { status: 'running' }, { status: 'done' }],
    });
    expect(await run()).toBeNull();
    expect(server.asked).toEqual([A, A, A]);
    expect(server.queued).toEqual([A]);
  });

  it('tries the next source when a job ends with an error', async () => {
    const server = fakeServer({ [A]: [failed('no video')], [B]: [{ status: 'done' }] });
    expect(await run()).toBeNull();
    expect(server.queued).toEqual([A, B]);
  });

  it('names the reason of the last source when none is left', async () => {
    fakeServer({ [A]: [failed('first')], [B]: [failed('ERROR: [youtube] x1: Video unavailable')] });
    expect(await run()).toMatchObject({ reason: 'Video unavailable' });
  });

  it('does not fetch the same USDB song twice', async () => {
    const server = fakeServer({ '7': [failed('no notes')] });
    const item = songRecipe(
      { artist: 'A', title: 'T', source: { usdbId: '7' } },
      { addedAt: 1, addedBy: 'a' },
    );
    expect(await run(item)).toMatchObject({ reason: 'no notes' });
    expect(server.queued).toEqual(['7']);
  });

  it('goes on after a short time without an answer, and starts no second download', async () => {
    const server = fakeServer({ [A]: ['silent', 502, { status: 'done' }] });
    expect(await run()).toBeNull();
    expect(server.queued).toEqual([A]);
  });

  it('gives up on a server that stays silent, and starts no second download', async () => {
    const server = fakeServer({ [A]: ['silent'] });
    expect(await run()).toBeInstanceOf(Error);
    expect(server.queued).toEqual([A]);
  });

  it('starts no other source for a job somebody cancelled', async () => {
    const server = fakeServer({ [A]: [404] });
    expect(await run()).toBeInstanceOf(Error);
    expect(server.queued).toEqual([A]);
  });

  it('finds the song of a job that was cleared from the list after it was done', async () => {
    fakeServer({ [A]: [{ status: 'running' }, 404] }, [{ artist: 'A', title: 'T' }]);
    expect(await run()).toBeNull();
  });
});
