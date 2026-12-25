/**
 * Stage and pult together on a simulated network: the last notes of a loop pass and of the song
 * count for a player on a phone (#1318). The clock is simulated and nothing is rendered.
 */
import { describe, expect, it } from 'vitest';
import type { InstrumentKind } from '../../../../modules/music-score';
import {
  applyRemoteJudged,
  openBeatOf,
  seatRemotes,
  stageClockOf,
} from '../../stage/engine/remote';
import { StageEngine } from '../../stage/engine/StageEngine';
import { nothingLeftToPlay } from '../../stage/engine/transport';
import { fakeSound, song } from '../../stage/engine/__tests__/fixtures';
import { accuracy } from '../../stage/logic/judging';
import type { StageMode } from '../../stage/engine/types';
import { PultEngine } from '../PultEngine';
import { packChart, songKeyOf } from '../logic/pultSong';

const STEP_MS = 10;
const BATCH_MS = 60;
const HEARTBEAT_MS = 2000;
/** The pult's clock is this far behind the stage's. */
const OFFSET_MS = 1000;
const LATENCIES = [0, 100, 300, 500];

interface Options {
  latencyMs: number;
  /** One way, stage to pult and back. */
  netMs?: number;
  beats: number[];
  dur?: number;
  inst?: InstrumentKind;
  loop?: boolean;
  mode?: StageMode;
  /** Note indexes the player plays on time in the first pass. */
  played?: number[];
}

/** A stage at 120 bpm and a pult on its piano part, joined by a network with a fixed delay. */
function room(o: Options) {
  const { latencyMs, netMs = 20, inst = 'keyboard', played = [] } = o;
  const s = song();
  const notes = o.beats.map((t) => ({ t, dur: o.dur ?? 0.25, pitch: 60 }));
  s.parts = s.parts.map((p) => (p.id === 'piano' ? { ...p, notes, guess: inst } : p));
  const key = songKeyOf(s);
  const time = { ms: 0 };
  const mail: { at: number; deliver: () => void }[] = [];
  const post = (deliver: () => void) => mail.push({ at: time.ms + netMs, deliver });
  const link = { up: true };

  const stage = new StageEngine(fakeSound());
  stage.loadSong(s, [{ partId: 'piano', inst }]);
  seatRemotes(stage, [{ id: 'a', name: 'Ann', partId: 'piano', inst }]);
  stage.setMode(o.mode ?? 'practice');
  stage.setSpeed(1);
  /** The pult gets its part (again), as after joining or changing the part. */
  const load = () => pult.loadChart(packChart(s, 'piano')!, inst, openBeatOf(stage, 'a'));
  const openPage = () => {
    const page = new PultEngine(fakeSound(), () => time.ms - OFFSET_MS);
    page.setOffset(OFFSET_MS);
    page.configureInput({ inputLatencyMs: latencyMs });
    return page;
  };
  let pult = openPage();
  load();
  /** The phone's page restarts; its seat stays because the stage got no LEAVE. */
  const reload = () => {
    pult = openPage();
    load();
    sendClock();
  };

  const sendClock = () => {
    const clock = stageClockOf(stage, key, time.ms);
    post(() => link.up && pult.applyClock(clock));
  };
  stage.subscribeLive(sendClock);
  if (o.loop) stage.setLoop(0);

  /** Every pass of the stage as it ended: accuracy and notes judged. */
  const passes: { accuracy: number; judged: number }[] = [];
  const player = () => stage.players[0];
  const totals = () => ({ accuracy: accuracy(player().stats), judged: player().stats.judged });
  stage.configureInput({ onLoopPass: () => passes.push(totals()) });
  const left = [...played];

  const step = () => {
    time.ms += STEP_MS;
    stage.tick(STEP_MS / 1000);
    if (time.ms % HEARTBEAT_MS === 0) sendClock();
    for (const m of mail.filter((x) => x.at <= time.ms)) {
      mail.splice(mail.indexOf(m), 1);
      m.deliver();
    }
    pult.tick(STEP_MS / 1000);
    const next = pult.players[0].notes[left[0]];
    if (next && pult.beat >= next.t) {
      left.shift();
      pult.hit(next.lane);
    }
    if (time.ms % BATCH_MS === 0) {
      const batch = pult.takeBatch();
      if (batch) post(() => link.up && applyRemoteJudged(stage, 'a', batch));
    }
  };
  /** Runs until `done` holds; the seconds it took. */
  const until = (done: () => boolean) => {
    const from = time.ms;
    while (!done() && time.ms - from < 30_000) step();
    expect(done()).toBe(true);
    return (time.ms - from) / 1000;
  };
  const go = () => {
    stage.start();
    return until(() => (o.loop ? passes.length > 0 : stage.state === 'done'));
  };
  return { stage, pult: () => pult, load, reload, link, passes, player, totals, until, go };
}

const BAR = [0, 1, 2, 3, 3.75];

describe('end of a loop pass with a player on a phone', () => {
  it.each(LATENCIES)('counts the last notes nobody played at %i ms', (latencyMs) => {
    const r = room({ latencyMs, beats: BAR, loop: true });
    r.go();
    expect(r.passes[0]).toEqual({ accuracy: 0, judged: 5 });
  });

  it.each(LATENCIES)('takes a last note played on time at %i ms', (latencyMs) => {
    const r = room({ latencyMs, beats: BAR, loop: true, played: [0, 1, 2, 3, 4] });
    r.go();
    expect(r.passes[0]).toEqual({ accuracy: 1, judged: 5 });
  });

  it.each(LATENCIES)('counts a last sung note at %i ms', (latencyMs) => {
    const r = room({ latencyMs, beats: BAR, loop: true, inst: 'vocals' });
    r.pult().setVoice(60, true);
    r.go();
    expect(r.passes[0]).toEqual({ accuracy: 1, judged: 5 });
  });

  it('starts every pass over with nothing of the last one, on a slow network too', () => {
    // 900 ms each way is more than the stage waits for: the last judgement comes in the next pass
    const r = room({ latencyMs: 300, netMs: 900, beats: BAR, loop: true, played: [0, 1, 2, 3, 4] });
    r.go();
    expect(r.passes[0].judged).toBe(4);
    expect(r.stage.beat).toBeLessThan(-1);
    r.until(() => r.stage.beat >= 0);
    expect(r.player().stats).toMatchObject({ judged: 0, score: 0, combo: 0 });
    expect(r.player().notes.every((n) => n.judged === null)).toBe(true);
  });

  it('tells the pult about the new pass in a song of one bar', () => {
    const r = room({ latencyMs: 0, beats: BAR, loop: true });
    r.stage.sections = r.stage.sections.slice(0, 1);
    r.go();
    r.until(() => r.passes.length === 2);
    expect(r.passes[1].judged).toBe(5);
  });
});

describe('end of the song with a player on a phone', () => {
  const END = [0, 15.75];

  it.each(LATENCIES)('judges the last note at %i ms', (latencyMs) => {
    const r = room({ latencyMs, beats: END });
    r.go();
    expect(r.totals()).toEqual({ accuracy: 0, judged: 2 });
  });

  it.each(LATENCIES)('takes a last note played on time at %i ms', (latencyMs) => {
    const r = room({ latencyMs, beats: END, played: [0, 1] });
    r.go();
    expect(r.totals()).toEqual({ accuracy: 1, judged: 2 });
  });

  it('does not offer to skip the rest before the phone judged the last note', () => {
    const r = room({ latencyMs: 500, beats: [0], played: [0] });
    r.stage.start();
    r.until(() => r.stage.beat >= 0.9);
    expect(nothingLeftToPlay(r.stage)).toBe(false);
    r.until(() => r.player().notes[0].judged === 'perfect');
    expect(nothingLeftToPlay(r.stage)).toBe(true);
  });
});

describe('a phone that is gone', () => {
  it('holds a loop pass for about a second at most', () => {
    const r = room({ latencyMs: 0, beats: BAR, loop: true });
    r.link.up = false;
    // lead-in of two beats, then the last note at beat 3.75
    expect(r.go()).toBeLessThan(5.75 / 2 + 1.2);
    expect(r.passes[0].judged).toBe(0);
  });

  it('holds the end of the song for about a second at most', () => {
    const r = room({ latencyMs: 0, beats: [0, 15.75] });
    r.link.up = false;
    expect(r.go()).toBeLessThan(19.75 / 2 + 1.2);
  });
});

describe('a phone that joins or follows a jump', () => {
  it.each(LATENCIES)('judges from the note the stage jumped to at %i ms', (latencyMs) => {
    const r = room({ latencyMs, beats: [0, 2, 3, 5.5, 5.9, 6, 7, 9] });
    r.stage.start();
    r.until(() => r.stage.beat >= 1.5);
    r.stage.seekTo(6);
    r.until(() => r.stage.beat >= 8.5);
    const judged = r.player().notes.map((n) => n.judged);
    expect(judged).toEqual(['miss', null, null, null, null, 'miss', 'miss', null]);
  });

  it('counts the notes again from where the stage jumped back to', () => {
    const r = room({ latencyMs: 300, beats: [0, 1, 1.9, 2, 3, 8] });
    r.stage.start();
    r.until(() => r.stage.beat >= 4.5);
    expect(r.player().stats.judged).toBe(5);
    r.stage.seekTo(2);
    // the notes at 2 and 3 are open again, not the one at 1.9
    expect(r.player().stats.judged).toBe(3);
    r.until(() => r.stage.beat >= 4.5);
    // and count once (#1622), on the phone too
    expect(r.player().stats.judged).toBe(5);
    expect(r.pult().players[0].stats.judged).toBe(5);
  });

  it('does not judge the notes before it got its part', () => {
    const r = room({ latencyMs: 100, beats: [0, 1, 2, 3, 8, 9] });
    r.stage.start();
    r.until(() => r.stage.beat >= 2.8);
    r.load();
    r.until(() => r.stage.beat >= 5);
    expect(r.pult().players[0].notes.map((n) => n.judged)).toEqual([
      null,
      null,
      null,
      'miss',
      null,
      null,
    ]);
  });
});

describe('a phone whose page reloads mid-song while its seat stays (#1623)', () => {
  const beats = [0, 1, 2, 3, 4, 5, 6, 7];

  it('is judged again from where the song is, but the run is not kept', () => {
    const r = room({ latencyMs: 100, beats });
    r.stage.start();
    r.until(() => r.stage.beat >= 3.5);
    expect(r.player().partial).toBeFalsy();
    r.reload();
    r.until(() => r.stage.state === 'done');
    expect(
      r
        .player()
        .notes.slice(4)
        .map((n) => n.judged),
    ).toEqual(Array(4).fill('miss'));
    expect(r.player().partial).toBe(true);
  });

  it('goes on in learn mode with the note the stage waits for', () => {
    const r = room({ latencyMs: 0, beats, mode: 'learn' });
    r.stage.setSpeed(1);
    r.stage.start();
    const waitsFor = (t: number) => r.until(() => r.stage.waitingFor?.pending[0]?.t === t);
    for (let i = 0; i < 3; i++) {
      waitsFor(i);
      r.pult().hit(60);
      r.until(() => r.player().notes[i].judged !== null);
    }
    waitsFor(3);
    r.reload();
    r.until(() => r.pult().state === 'playing' && r.pult().beat > 3);
    r.pult().hit(60);
    r.until(() => r.player().notes[3].judged !== null);
    waitsFor(4);
  });
});
