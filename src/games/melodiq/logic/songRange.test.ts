import { describe, expect, it } from 'vitest';
import { songEndSec, songStartSec, type TxtHeaders } from './songRange';

describe('songRange', () => {
  it('reads #START as seconds and #END as milliseconds', () => {
    const headers = { START: '12,5', END: '183500' };
    expect(songStartSec(headers)).toBe(12.5);
    expect(songEndSec(headers)).toBe(183.5);
  });

  it('takes a small #END as seconds, like the library duration', () => {
    expect(songEndSec({ END: '210' })).toBe(210);
  });

  it('plays the whole file without usable headers', () => {
    const unusable: TxtHeaders[] = [
      undefined,
      {},
      { START: '', END: '' },
      { START: '-3', END: 'x' },
    ];
    for (const headers of unusable) {
      expect(songStartSec(headers)).toBe(0);
      expect(songEndSec(headers)).toBeNull();
    }
  });

  it('ignores an #END that is not after #START', () => {
    expect(songEndSec({ START: '60', END: '30000' })).toBeNull();
  });
});
