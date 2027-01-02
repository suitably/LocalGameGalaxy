import type { TempoEvent } from './types';

/** A tempo mark of a written bar. */
export interface TempoMark {
  /** Index of the written bar. */
  bar: number;
  /** Place inside the bar, 0 (its start) to 1. */
  pos: number;
  bpm: number;
}

/**
 * Tempo map of the played bars. A bar that is played again (repeat, D.C., D.S.) starts at the
 * tempo it started at the first time, not at that of the bar before the jump. A bar reached for
 * the first time goes on at the current tempo, so a rit. in a skipped first ending stays there.
 * Bars before the first mark take its tempo. `marks` are in written order.
 */
export function playedTempoMap(
  marks: TempoMark[],
  order: number[],
  starts: number[],
  lengths: number[],
): TempoEvent[] {
  const byBar = new Map<number, TempoMark[]>();
  for (const m of marks) byBar.set(m.bar, [...(byBar.get(m.bar) ?? []), m]);
  const firstMarked = order.find((k) => byBar.has(k));
  let bpm = firstMarked === undefined ? 120 : (byBar.get(firstMarked)?.[0].bpm ?? 120);
  const map: TempoEvent[] = [{ beat: 0, bpm }];
  const set = (beat: number, next: number) => {
    if (next === bpm) return;
    bpm = next;
    // two marks on one beat: the later one counts
    if (map[map.length - 1].beat === beat) map.pop();
    map.push({ beat, bpm });
  };
  const startTempo = new Map<number, number>();
  order.forEach((k, idx) => {
    const own = byBar.get(k) ?? [];
    const atStart = own.filter((m) => m.pos <= 0).pop()?.bpm;
    const start = atStart ?? startTempo.get(k) ?? bpm;
    startTempo.set(k, start);
    set(starts[idx], start);
    for (const m of own) if (m.pos > 0) set(starts[idx] + m.pos * lengths[idx], m.bpm);
  });
  return map;
}
