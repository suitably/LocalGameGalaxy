import { describe, expect, it } from 'vitest';
import { RecentMessages } from './recentMessages';

describe('RecentMessages', () => {
  it('knows a message again, per channel', () => {
    const recent = new RecentMessages();
    expect(recent.seenBefore('a', 'm1')).toBe(false);
    expect(recent.seenBefore('a', 'm2')).toBe(false);
    expect(recent.seenBefore('a', 'm1')).toBe(true);
    expect(recent.seenBefore('b', 'm1')).toBe(false);
  });

  it('forgets the oldest message beyond its limit', () => {
    const recent = new RecentMessages(2);
    ['m1', 'm2', 'm3'].forEach((m) => recent.seenBefore('a', m));
    expect(recent.seenBefore('a', 'm3')).toBe(true);
    expect(recent.seenBefore('a', 'm2')).toBe(true);
    expect(recent.seenBefore('a', 'm1')).toBe(false);
  });

  it('forgets a channel and everything', () => {
    const recent = new RecentMessages();
    recent.seenBefore('a', 'm1');
    recent.seenBefore('b', 'm1');
    recent.forget('a');
    expect(recent.seenBefore('a', 'm1')).toBe(false);
    recent.clear();
    expect(recent.seenBefore('b', 'm1')).toBe(false);
  });
});
