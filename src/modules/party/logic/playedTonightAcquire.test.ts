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

type Answer = object | number | 'silent' | 'hangs';

/**
 * A server that names a job after the video or USDB id it fetches. `statuses` are its answers per
 * job, a number for a refusal; the last one stays.
 */
function fakeServer(statuses: Record<string, Answer[]>, library: object[] = []) {
  const queued: string[] = [];
  const asked: string[] = [];
  const askedAt: number[] = [];
  const jobs: { usdbId?: string; youtubeUrl?: string; newSongsOnly?: boolean }[] = [];
  const answer = (value: Answer) => {
    if (value === 'silent') throw new TypeError('Failed to fetch');
    if (typeof value !== 'number') return Response.json(value);
    const error = { 403: 'Refused', 404: 'Job not found' }[value];
    return Response.json(error ? { error } : {}, { status: value });
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/usdb/search'))
        return Response.json({ songs: [{ usdbId: '7', artist: 'A', title: 'T' }] });
      if (url.includes('/api/usdb/download')) {
        const [job] = JSON.parse(init?.body as string) as typeof jobs;
        jobs.push(job);
        const id = job.youtubeUrl?.slice(-11) ?? job.usdbId!;
        queued.push(id);
        return Response.json({ jobIds: [id] });
      }
      if (url.includes('/api/songs')) return Response.json(library);
      const id = url.split('/status/')[1];
      asked.push(id);
      askedAt.push(Date.now());
      const left = statuses[id];
      const next = left.length > 1 ? left.shift()! : left[0];
      if (next !== 'hangs') return answer(next);
      const { signal } = init!;
      return new Promise<Response>((_, reject) =>
        signal!.addEventListener('abort', () => reject(signal!.reason as Error)),
      );
    }),
  );
  return { queued, asked, askedAt, jobs };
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

  it('asks for the lyrics with the video too, so no karaoke song comes without them', async () => {
    const server = fakeServer({ '7': [failed('no video')], [A]: [{ status: 'done' }] });
    const item = songRecipe(
      { artist: 'A', title: 'T', source: { usdbId: '7', youtubeUrl: FIRST } },
      { addedAt: 1, addedBy: 'a' },
    );
    expect(await run(item)).toBeNull();
    expect(server.queued).toEqual(['7', A]);
    expect(server.jobs[1]).toMatchObject({ usdbId: '7', youtubeUrl: FIRST });
  });

  it('ends at once with the reason when the server refuses this device', async () => {
    const server = fakeServer({ [A]: [403] });
    expect(await run()).toMatchObject({ reason: 'Refused' });
    expect(server.asked).toEqual([A]);
    expect(server.queued).toEqual([A]);
  });

  it('does not wait minutes for a server that swallows the requests', async () => {
    const server = fakeServer({ [A]: ['hangs'] });
    expect(await run()).toBeInstanceOf(Error);
    expect(server.askedAt.at(-1)! - server.askedAt[0]).toBeLessThan(150_000);
  });

  it('counts a song an earlier try brought as added, and joins a job that still runs', async () => {
    const server = fakeServer({ [A]: [failed('there already')], [B]: [failed('there already')] }, [
      { artist: 'A', title: 'T' },
    ]);
    expect(await run()).toBeNull();
    expect(server.jobs.every((job) => job.newSongsOnly)).toBe(true);
  });

  it('finds the song of a job that was cleared from the list after it was done', async () => {
    fakeServer({ [A]: [{ status: 'running' }, 404] }, [{ artist: 'A', title: 'T' }]);
    expect(await run()).toBeNull();
  });
});
