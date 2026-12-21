import { describe, expect, it } from 'vitest';
import { createActiveSingersList } from './activeSingersList';
import type { MelodiqParticipant } from '../types';

const p = (id: string) => ({ id, name: id, deviceId: id }) as MelodiqParticipant;

describe('createActiveSingersList', () => {
  it('a toggle right after set builds on the new list and persists it', () => {
    const saved: MelodiqParticipant[][] = [];
    const list = createActiveSingersList(
      null,
      () => {},
      (n) => saved.push(n),
      () => [p('default')],
    );
    list.set([p('a')]);
    list.update((l) => [...l, p('b')]);
    expect(saved).toEqual([[p('a'), p('b')]]);
  });

  it('supports updater functions and does not persist on set', () => {
    const saved: unknown[] = [];
    const list = createActiveSingersList(
      [p('a')],
      () => {},
      (n) => saved.push(n),
      () => [],
    );
    list.set((prev) => [...(prev ?? []), p('c')]);
    expect(list.ref.current).toEqual([p('a'), p('c')]);
    expect(saved).toEqual([]);
  });

  it('falls back to the default list when none is set', () => {
    const list = createActiveSingersList(
      null,
      () => {},
      () => {},
      () => [p('d')],
    );
    list.update((l) => [...l, p('e')]);
    expect(list.ref.current).toEqual([p('d'), p('e')]);
  });
});
