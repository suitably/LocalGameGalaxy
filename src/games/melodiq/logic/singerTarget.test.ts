import { describe, expect, it } from 'vitest';
import type { MelodiqParticipant } from '../types';
import { addPending, applyPendingToggles, prunePending } from './singerTarget';

const singer = (id: string): MelodiqParticipant => ({ deviceId: id, profileId: id, name: id });
const join = { id: 'me', wantIn: true, profile: { name: 'Me', hue: 10 }, at: 1000 };
const leave = { id: 'me', wantIn: false, at: 1000 };

describe('singerTarget pending overlay', () => {
  it('shows a pending join at once', () => {
    const shown = applyPendingToggles([singer('a')], [join]);
    expect(shown.map((p) => p.deviceId)).toEqual(['a', 'me']);
    expect(shown[1].name).toBe('Me');
  });

  it('shows a pending leave at once', () => {
    expect(applyPendingToggles([singer('a'), singer('me')], [leave])).toEqual([singer('a')]);
  });

  it('does not toggle twice once the host list already matches', () => {
    const list = [singer('me')];
    expect(applyPendingToggles(list, [join])).toBe(list);
  });

  it('matches by peer id too', () => {
    const list = [singer('peer-1')];
    expect(applyPendingToggles(list, [{ ...join, id: 'dev', peerId: 'peer-1' }])).toBe(list);
  });

  it('drops a toggle the host confirmed', () => {
    expect(prunePending([singer('me')], [join], 1100)).toEqual([]);
    expect(prunePending([], [leave], 1100)).toEqual([]);
  });

  it('keeps an unconfirmed toggle until the timeout, then reverts', () => {
    expect(prunePending([], [join], 2000)).toEqual([join]);
    expect(prunePending([], [join], 4000)).toEqual([]);
  });

  it('returns the same array when nothing changes', () => {
    const pending = [join];
    expect(prunePending([], pending, 1500)).toBe(pending);
  });

  it('replaces an older toggle of the same singer', () => {
    expect(addPending([join], leave)).toEqual([leave]);
  });
});
