import { describe, expect, it } from 'vitest';
import type { SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';
import {
  erroredDownloads,
  findJobSong,
  shortDownloadError,
  waitingDownloads,
} from './downloadPlaceholders';

const song = (over: Partial<SongMeta>): SongMeta => ({ id: 's', title: 'T', artist: 'A', ...over });
const job = (over: Partial<DownloadJob>): DownloadJob => ({
  jobId: 'j1',
  status: 'error',
  progress: 0,
  error: 'broken',
  log: [],
  ...over,
});

describe('download placeholders', () => {
  const placeholder = song({ id: 'dl-j1', isDownloading: true, jobId: 'j1' });

  it('collects the songs that wait for a job, once each', () => {
    const waiting = waitingDownloads([placeholder, song({}), null, undefined, placeholder]);
    expect([...waiting.keys()]).toEqual(['j1']);
  });

  it('reports only failed download jobs that a placeholder waits for', () => {
    const waiting = waitingDownloads([placeholder]);
    expect(erroredDownloads(waiting, [job({}), job({ jobId: 'other' })])).toEqual([
      { song: placeholder, kind: 'error', error: 'broken' },
    ]);
    expect(erroredDownloads(waiting, [job({ status: 'running' })])).toEqual([]);
    // the song exists, only its stems are missing (#944)
    expect(erroredDownloads(waiting, [job({ type: 'separate' })])).toEqual([]);
  });

  it('finds the song of a job by id first, then by title and artist', () => {
    const library = [song({ id: 'x', title: 'One' }), song({ id: 'y', title: 'Two' })];
    expect(findJobSong(library, { songId: 'y', title: 'one', artist: 'a' })?.id).toBe('y');
    expect(findJobSong(library, { songId: 'gone', title: 'one', artist: 'a' })?.id).toBe('x');
    expect(findJobSong(library, { title: 'One', artist: 'B' })).toBeUndefined();
  });

  it('keeps the readable part of an error', () => {
    const raw = 'yt-dlp exit 1: WARNING: old version\nERROR: [youtube] dQw4: Video unavailable\n';
    expect(shortDownloadError(raw)).toBe('Video unavailable');
    expect(shortDownloadError('ERROR: Unable to download webpage')).toBe(
      'Unable to download webpage',
    );
    expect(shortDownloadError('Restart the server.')).toBe('Restart the server.');
    expect(shortDownloadError(null)).toBe('');
    expect(shortDownloadError('x'.repeat(300))).toHaveLength(120);
  });
});
