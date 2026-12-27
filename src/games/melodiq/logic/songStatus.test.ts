import { describe, expect, it } from 'vitest';
import {
  aiJobKind,
  coverUrlOf,
  findActiveJob,
  jobLabelKey,
  showsDownloadButton,
  type JobLike,
} from './songStatus';

const job = (over: Partial<JobLike>): JobLike => ({
  jobId: 'j1',
  status: 'running',
  progress: 10,
  ...over,
});

describe('aiJobKind', () => {
  it('recognises AI jobs only', () => {
    expect(aiJobKind('full-sync')).toBe('full-sync');
    expect(aiJobKind('separate')).toBe('separate');
    expect(aiJobKind('install')).toBeNull();
    expect(aiJobKind(undefined)).toBeNull();
  });
});

describe('jobLabelKey', () => {
  it('picks the label by job type, then download state', () => {
    expect(jobLabelKey('full-sync')).toBe('melodiq.ai_sync_active');
    expect(jobLabelKey('separate', true)).toBe('melodiq.vocal_separation_active');
    expect(jobLabelKey(undefined, true)).toBe('melodiq.downloading');
    expect(jobLabelKey('install', false)).toBe('melodiq.processing');
  });
});

describe('coverUrlOf', () => {
  it('prefers cover over thumbnail and ignores non-strings', () => {
    expect(coverUrlOf({ cover: 'a', coverThumbnail: 'b' })).toBe('a');
    expect(coverUrlOf({ coverThumbnail: 'b' })).toBe('b');
    expect(coverUrlOf({ cover: new Blob() })).toBeNull();
    expect(coverUrlOf({ cover: '' })).toBeNull();
  });
  it('honours hasCover=false', () => {
    expect(coverUrlOf({ hasCover: false, cover: 'a' })).toBeNull();
    expect(coverUrlOf({ hasCover: true, cover: 'a' })).toBe('a');
  });
});

describe('findActiveJob', () => {
  it('matches by song id, job id, safe name or USDB id', () => {
    expect(findActiveJob({ id: 's1' }, [job({ songId: 's1' })])).toBeDefined();
    expect(findActiveJob({ jobId: 'j1' }, [job({})])).toBeDefined();
    expect(findActiveJob({ txtPath: '/a/b/Song.txt' }, [job({ safeName: 'Song' })])).toBeDefined();
    expect(findActiveJob({ usdbId: 5 }, [job({ usdbId: '5' })])).toBeDefined();
    expect(findActiveJob({ usdbId: 5 }, [job({ usdbId: '6' })])).toBeUndefined();
    expect(findActiveJob({}, [job({ usdbId: null })])).toBeUndefined();
  });
  it('prefers a running AI job to a download into the folder of the song', () => {
    const jobs = [job({ songId: 's1' }), job({ songId: 's1', jobId: 'j2', type: 'separate' })];
    expect(findActiveJob({ id: 's1' }, jobs)?.jobId).toBe('j2');
  });
  it('ignores finished jobs and other songs', () => {
    expect(findActiveJob({ id: 's1' }, [job({ songId: 's1', status: 'done' })])).toBeUndefined();
    expect(findActiveJob({ id: 's1' }, [job({ songId: 's1', status: 'error' })])).toBeUndefined();
    expect(findActiveJob({ id: 's2' }, [job({ songId: 's1' })])).toBeUndefined();
    expect(findActiveJob({ id: 's1' }, undefined)).toBeUndefined();
  });
});

describe('showsDownloadButton', () => {
  const base = { hasUsdbId: true, hasAction: true };
  it('is shown for a not stored song with handler and USDB id', () => {
    expect(showsDownloadButton(base)).toBe(true);
  });
  it('is hidden while downloading, when stored, with a job, or without id or handler', () => {
    expect(showsDownloadButton({ ...base, isDownloading: true })).toBe(false);
    expect(showsDownloadButton({ ...base, isDownloaded: true })).toBe(false);
    expect(showsDownloadButton({ ...base, hasActiveJob: true })).toBe(false);
    expect(showsDownloadButton({ ...base, hasUsdbId: false })).toBe(false);
    expect(showsDownloadButton({ ...base, hasAction: false })).toBe(false);
  });
});
