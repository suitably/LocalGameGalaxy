import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../../../lib/storage';
import { newStats } from '../judging';
import {
  leaderboard,
  MAX_RESULTS,
  mergeResults,
  parseResults,
  readResults,
  runResults,
  saveResults,
  subscribeResults,
  getResultsVersion,
  isRatedRun,
  resultModeOf,
  type FinishedRun,
  type SongResult,
} from '../songResults';

const song = { key: 'k1', title: 'Ode' };

const result = (over: Partial<SongResult>): SongResult => ({
  songKey: 'k1',
  title: 'Ode',
  player: 'Ann',
  seat: 1,
  partName: 'Piano',
  inst: 'keyboard',
  score: 1000,
  accuracy: 0.8,
  stars: 2,
  maxCombo: 10,
  mode: 'perform',
  speed: 1,
  at: 1,
  ...over,
});

function player(
  no: number,
  score: number,
  opts: { name?: string; remoteId?: string; partial?: boolean } = {},
) {
  const stats = newStats(0);
  stats.score = score;
  stats.judged = score ? 10 : 0;
  stats.weightSum = score ? 9 : 0;
  stats.maxCombo = 5;
  return {
    no,
    ...opts,
    part: { name: `Part ${no}` },
    instrument: { kind: 'guitar' as const },
    stats,
  };
}

const run = (players: FinishedRun['players'], over: Partial<FinishedRun> = {}): FinishedRun => ({
  mode: 'perform',
  speed: 1,
  loop: null,
  partial: false,
  players,
  ...over,
});

describe('song results (#699)', () => {
  beforeEach(() => storage.remove(STORAGE_KEYS.MELODIQ_NOTES_RESULTS));

  it('leaves out a player who was not there from the start (#1624)', () => {
    const late = player(2, 300, { name: 'Ben', remoteId: 'b', partial: true });
    const kept = runResults(run([player(1, 500), late]), song, 'Ann', 5);
    expect(kept.map((r) => r.player)).toEqual(['Ann']);
  });

  it('counts full runs in perform mode at full speed and in practice mode at any speed', () => {
    const p = [player(1, 500)];
    const kept = (over: Partial<FinishedRun>) =>
      runResults(run(p, over), song, 'Ann', 5).map((r) => [r.mode, r.speed]);
    expect(kept({})).toEqual([['perform', 1]]);
    expect(kept({ mode: 'practice', speed: 0.5 })).toEqual([['practice', 0.5]]);
    expect(kept({ mode: 'practice', speed: 1 })).toEqual([['practice', 1]]);
    // the speed is kept in whole percent
    expect(kept({ mode: 'practice', speed: 0.7500001 })).toEqual([['practice', 0.75]]);
    // learn mode waits for the player (#899: not kept), a loop is not the whole song
    expect(kept({ mode: 'learn', speed: 0.5 })).toEqual([]);
    expect(kept({ speed: 0.75 })).toEqual([]);
    expect(kept({ loop: { from: 0, to: 4 } })).toEqual([]);
    expect(kept({ mode: 'practice', speed: 0.5, loop: { from: 0, to: 4 } })).toEqual([]);
    // a loop that ended, a jump or a change of mode or speed during the run: not the whole song
    expect(kept({ partial: true })).toEqual([]);
    expect(kept({ mode: 'practice', speed: 0.5, partial: true })).toEqual([]);
    const settings = { loop: null, partial: false };
    expect(resultModeOf({ ...settings, mode: 'practice', speed: 0.5 })).toBe('practice');
    expect(isRatedRun({ ...settings, mode: 'practice', speed: 1 })).toBe(false);
  });

  it('keeps one practice best per player, song and speed, apart from the rated best', () => {
    const practice = (speed: number, score: number, at = 1) =>
      result({ mode: 'practice', speed, score, at });
    saveResults([result({ score: 900 }), practice(0.5, 700), practice(0.75, 400)]);
    saveResults([practice(0.5, 600, 2), practice(0.75, 650, 3), practice(1, 2000, 4)]);
    const stored = readResults();
    expect(stored.map((r) => [r.mode, r.speed, r.score])).toEqual([
      ['perform', 1, 900],
      ['practice', 0.5, 700],
      ['practice', 0.75, 650],
      ['practice', 1, 2000],
    ]);
    // the leaderboard ranks rated runs only
    expect(leaderboard(stored, 'k1').map((r) => r.score)).toEqual([900]);
  });

  it('names pults by their name, a single local player by the device name, else by seat', () => {
    const solo = runResults(
      run([player(1, 500), player(2, 300, { name: 'Bo', remoteId: 'r' })]),
      song,
      'Ann',
      5,
    );
    expect(solo.map((r) => [r.player, r.seat])).toEqual([
      ['Ann', 1],
      ['Bo', 2],
    ]);
    expect(solo[0]).toMatchObject({
      accuracy: 0.9,
      stars: 3,
      score: 500,
      partName: 'Part 1',
      at: 5,
    });
    const shared = runResults(run([player(1, 500), player(2, 300)]), song, 'Ann', 5);
    expect(shared.map((r) => r.player)).toEqual([null, null]);
    const silent = runResults(run([player(1, 500), player(2, 0)]), song, 'Ann', 5);
    expect(silent).toHaveLength(1);
  });

  it('stores the best result per player and song', () => {
    saveResults([result({ score: 1000 })]);
    saveResults([result({ score: 800, at: 2 })]);
    expect(readResults()).toEqual([result({ score: 1000 })]);
    saveResults([result({ score: 1200, at: 3 })]);
    expect(readResults()).toEqual([result({ score: 1200, at: 3 })]);
    // same points, better accuracy wins; names match case-insensitively
    saveResults([result({ score: 1200, accuracy: 0.9, player: 'ann', at: 4 })]);
    expect(readResults()).toHaveLength(1);
    expect(readResults()[0]).toMatchObject({ accuracy: 0.9, at: 4 });
    // another song and another player get their own entries
    saveResults([
      result({ songKey: 'k2' }),
      result({ player: 'Bo' }),
      result({ player: null, seat: 2 }),
    ]);
    expect(readResults()).toHaveLength(4);
  });

  it('tells subscribers when a save stored something new', () => {
    let calls = 0;
    const off = subscribeResults(() => calls++);
    const before = getResultsVersion();
    saveResults([result({ score: 1000 })]);
    saveResults([result({ score: 800, at: 2 })]);
    expect(calls).toBe(1);
    expect(getResultsVersion()).toBe(before + 1);
    off();
    saveResults([result({ score: 1500 })]);
    expect(calls).toBe(1);
  });

  it('drops the oldest results beyond the limit', () => {
    const many = Array.from({ length: MAX_RESULTS + 3 }, (_, i) =>
      result({ player: `P${i}`, at: i }),
    );
    const kept = mergeResults([], many);
    expect(kept).toHaveLength(MAX_RESULTS);
    expect(kept.some((r) => r.at < 3)).toBe(false);
  });

  it('sorts the leaderboard and gives tied scores the same rank', () => {
    const board = leaderboard(
      [
        result({ player: 'C', score: 900, at: 1 }),
        result({ player: 'A', score: 1000, accuracy: 0.7, at: 3 }),
        result({ player: 'B', score: 1000, accuracy: 0.9, at: 4 }),
        result({ player: 'D', score: 1000, accuracy: 0.7, at: 2 }),
        result({ player: 'E', score: 500, songKey: 'other' }),
        result({ player: 'F', score: 100, at: 5 }),
      ],
      'k1',
    );
    expect(board.map((r) => [r.player, r.rank])).toEqual([
      ['B', 1],
      ['D', 1],
      ['A', 1],
      ['C', 4],
      ['F', 5],
    ]);
  });

  it('ignores stored entries it does not understand', () => {
    expect(parseResults('x')).toEqual([]);
    expect(parseResults([result({}), { songKey: 'k' }, null])).toEqual([result({})]);
    expect(parseResults([{ ...result({}), mode: 'learn' }])).toEqual([]);
    expect(parseResults([{ ...result({}), mode: 'practice', speed: undefined }])).toEqual([]);
    expect(parseResults([{ ...result({}), mode: 'practice', speed: 0 }])).toEqual([]);
    storage.setJson(STORAGE_KEYS.MELODIQ_NOTES_RESULTS, { bad: true });
    expect(readResults()).toEqual([]);
  });

  it('reads entries from before #899 as rated runs at full speed', () => {
    const old: Record<string, unknown> = { ...result({}) };
    delete old.mode;
    delete old.speed;
    expect(parseResults([old])).toEqual([result({})]);
    // a stray speed on a rated entry is ignored
    expect(parseResults([{ ...old, speed: 0.5 }])).toEqual([result({})]);
    expect(parseResults([result({ mode: 'practice', speed: 0.25 })])[0]).toMatchObject({
      mode: 'practice',
      speed: 0.25,
    });
  });
});
