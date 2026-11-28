import { lowerBound, type Judgement, type StageNote } from '../logic/charts';
import {
  centsOff,
  GOOD_SEC,
  LEARN_LATE_SEC,
  onPitch,
  pendingNotes,
  pitchJudgement,
  resetTotals,
  type BeatRange,
} from '../logic/judging';
import type { StageEngine } from './StageEngine';
import type { StagePlayer } from './types';

const HISTORY_BEATS = 4;

type Judge = (p: StagePlayer, n: StageNote, kind: Judgement) => void;
const inLoop = (loop: BeatRange | null, t: number) => !loop || (t >= loop.from && t < loop.to);

/** Pitch view: credit the time sung on pitch, judge notes once they are over, keep the pitch trail. */
export function advanceSinging(
  p: StagePlayer,
  beat: number,
  beatsPassed: number,
  loop: BeatRange | null,
  judge: Judge,
) {
  const { pitch, singing } = p.voice;
  for (
    let k = lowerBound(p.notes, beat - p.maxDur);
    k < p.notes.length && p.notes[k].t <= beat;
    k++
  ) {
    const n = p.notes[k];
    if (!n.judged && beat < n.t + n.dur && singing && onPitch(pitch, n.pitch)) {
      // the mean deviation over the time held on pitch, weighted by that time
      const held = n.acc + beatsPassed;
      if (held > 0)
        n.cents = Math.round(
          ((n.cents ?? 0) * n.acc + centsOff(pitch, n.pitch) * beatsPassed) / held,
        );
      n.acc = held;
    }
  }
  while (p.missIdx < p.notes.length && beat >= p.notes[p.missIdx].t + p.notes[p.missIdx].dur) {
    const n = p.notes[p.missIdx++];
    if (!n.judged && inLoop(loop, n.t)) judge(p, n, pitchJudgement(n.acc / n.dur));
  }
  trackVoice(p, beat);
}

/** Keeps the sung pitch trail of the last beats (also for a pult's player, judged on the pult). */
export function trackVoice(p: StagePlayer, beat: number) {
  p.history.push({ beat, pitch: p.voice.singing ? p.voice.pitch : null });
  while (p.history.length && p.history[0].beat < beat - HISTORY_BEATS) p.history.shift();
}

/** Learn mode, pitch view: the song may go on once the player sings the awaited note. */
export function startAwaitedNote(p: StagePlayer) {
  const n = p.pending[0];
  if (n && p.voice.singing && onPitch(p.voice.pitch, n.pitch)) n.started = true;
}

/**
 * Learn mode: the beat the song may reach by `next`, and who it waits for. A pult's player too:
 * the stage waits until the pult's judgement arrives.
 */
export function learnWait(e: StageEngine, next: number): number {
  e.waitingFor = null;
  if (e.mode !== 'learn') return next;
  let waitAt = Infinity;
  for (const p of e.players) {
    const singing = p.instrument.view === 'pitch';
    p.pending = pendingNotes(p.notes, e.loop, singing);
    const first = p.pending[0];
    if (!first) continue;
    // a hit (input latency removed) that comes a little late still counts without a stop
    const at = singing
      ? first.t
      : first.t + (LEARN_LATE_SEC + e.inputLatencyMs / 1000) / e.secPerBeat(first.t);
    if (next >= at && at < waitAt) {
      e.waitingFor = p;
      waitAt = at;
    }
  }
  return e.waitingFor ? Math.max(e.beat, waitAt) : next;
}

/** Practice and perform: notes that passed the timing window unplayed are misses. */
export function advanceMisses(
  p: StagePlayer,
  beat: number,
  secPerBeat: (t: number) => number,
  loop: BeatRange | null,
  judge: Judge,
) {
  while (
    p.missIdx < p.notes.length &&
    (beat - p.notes[p.missIdx].t) * secPerBeat(p.notes[p.missIdx].t) > GOOD_SEC
  ) {
    const n = p.notes[p.missIdx++];
    if (!n.judged && inLoop(loop, n.t)) judge(p, n, 'miss');
  }
}

/**
 * Clears judgements in a beat range so a loop can be played again; a new loop pass (`newPass`)
 * also starts the totals over, so score and accuracy show that pass.
 */
export function resetRange(
  p: StagePlayer,
  from: number,
  to: number,
  restartBeat: number,
  newPass = false,
) {
  if (newPass) resetTotals(p.stats);
  for (const n of p.notes) {
    if (n.t >= from && n.t < to) {
      n.judged = null;
      n.acc = 0;
      n.started = false;
      delete n.cents;
    }
  }
  p.missIdx = lowerBound(p.notes, restartBeat);
  p.history = [];
}

/** One frame for one player: judging on this screen, or only the pitch trail for a pult's player. */
export function advancePlayer(e: StageEngine, p: StagePlayer, beatsPassed: number) {
  if (p.remoteId) {
    // the pult judges; learn mode only needs to know that the awaited note is being sung
    trackVoice(p, e.beat);
    if (e.waitingFor === p) startAwaitedNote(p);
  } else if (p.instrument.view === 'pitch') {
    if (e.waitingFor) startAwaitedNote(p);
    advanceSinging(p, e.beat, beatsPassed, e.loop, e.judge);
  } else if (e.mode !== 'learn') advanceMisses(p, e.beat, e.secPerBeat, e.loop, e.judge);
  p.pending = pendingNotes(p.notes, e.loop, p.instrument.view === 'pitch');
}
