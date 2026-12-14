import { describe, expect, it } from 'vitest';
import {
  outcomeOfPlay,
  parseSongRequestResult,
  rejectionOf,
  resolveForcePlay,
} from './songRequestOutcome';
import { outcomeMessageKey } from './songRequestFeedback';

describe('song request outcome', () => {
  it('plays at once when forced or nothing is playing, else queues', () => {
    expect(resolveForcePlay(true, true)).toBe(true);
    expect(resolveForcePlay(false, false)).toBe(true);
    expect(resolveForcePlay(false, true)).toBe(false);
    expect(outcomeOfPlay(true)).toEqual({ status: 'started' });
    expect(outcomeOfPlay(false)).toEqual({ status: 'queued' });
  });

  it('rejects guests first, then unknown songs', () => {
    expect(rejectionOf('guest', true)).toEqual({ status: 'rejected', reason: 'not_allowed' });
    expect(rejectionOf('guest', false)).toEqual({ status: 'rejected', reason: 'not_allowed' });
    expect(rejectionOf('admin', false)).toEqual({ status: 'rejected', reason: 'song_not_found' });
    expect(rejectionOf('queue_contributor', true)).toBeNull();
  });

  it('parses a reply and drops broken ones', () => {
    const ok = {
      type: 'queue.select_result',
      from: 'host',
      to: 'p',
      songId: 's',
      outcome: { status: 'rejected', reason: 'song_not_found' },
    };
    expect(parseSongRequestResult(ok)).toEqual(ok);
    expect(
      parseSongRequestResult({ ...ok, outcome: { status: 'rejected', reason: 'x' } }),
    ).toBeNull();
    expect(parseSongRequestResult({ ...ok, outcome: { status: 'maybe' } })).toBeNull();
    expect(parseSongRequestResult({ ...ok, to: '' })).toBeNull();
    expect(parseSongRequestResult({ ...ok, type: 'queue.add' })).toBeNull();
  });

  it('maps every outcome to a message key', () => {
    expect(outcomeMessageKey({ status: 'started' })).toBe('melodiq.playing_song');
    expect(outcomeMessageKey({ status: 'queued' })).toBe('melodiq.added_to_queue');
    expect(outcomeMessageKey({ status: 'rejected', reason: 'not_allowed' })).toBe(
      'melodiq.guest_cannot_select',
    );
  });
});
