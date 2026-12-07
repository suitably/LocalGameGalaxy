import { describe, expect, it } from 'vitest';
import { currentSeparationFailure, parseSeparationFailure } from './separationFailure';

const oom = { reason: 'out-of-memory' as const, message: 'stopped by the system' };
const job = (status: 'pending' | 'running' | 'done' | 'error', extra = {}) => ({
  songId: 's1',
  type: 'separate',
  status,
  error: status === 'error' ? 'boom' : null,
  ...extra,
});

describe('parseSeparationFailure', () => {
  it('reads a server failure and falls back to "failed" for an unknown reason', () => {
    expect(parseSeparationFailure({ reason: 'out-of-memory', message: 'x', at: 't' })).toEqual({
      reason: 'out-of-memory',
      message: 'x',
    });
    expect(parseSeparationFailure({ reason: 'other', message: 'x' })?.reason).toBe('failed');
  });

  it('ignores values that are not a failure', () => {
    expect(parseSeparationFailure(undefined)).toBeUndefined();
    expect(parseSeparationFailure('x')).toBeUndefined();
    expect(parseSeparationFailure({ reason: 'failed' })).toBeUndefined();
  });
});

describe('currentSeparationFailure', () => {
  it('shows the failure stored with the song when no job of this session ran', () => {
    expect(currentSeparationFailure({ id: 's1', separationFailure: oom }, [])).toEqual(oom);
    expect(currentSeparationFailure({ id: 's1' }, [])).toBeNull();
    expect(currentSeparationFailure(null, [])).toBeNull();
  });

  it('hides it while a separation of the song is queued or running', () => {
    const song = { id: 's1', separationFailure: oom };
    expect(currentSeparationFailure(song, [job('pending')])).toBeNull();
    expect(currentSeparationFailure(song, [job('error'), job('running')])).toBeNull();
  });

  it('the newest finished separation job of the song decides', () => {
    const song = { id: 's1', separationFailure: oom };
    expect(currentSeparationFailure(song, [job('error'), job('done')])).toBeNull();
    expect(
      currentSeparationFailure({ id: 's1' }, [job('done'), job('error', { failure: oom })]),
    ).toEqual(oom);
    expect(currentSeparationFailure({ id: 's1' }, [job('error')])).toEqual({
      reason: 'failed',
      message: 'boom',
    });
  });

  it('ignores jobs of other songs and other job types', () => {
    const jobs = [job('error', { songId: 's2' }), job('error', { type: 'full-sync' })];
    expect(currentSeparationFailure({ id: 's1' }, jobs)).toBeNull();
  });
});
