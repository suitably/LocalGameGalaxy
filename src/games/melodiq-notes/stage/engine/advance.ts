import { lowerBound, type Judgement, type StageNote } from '../logic/charts';
import {
  centsOff,
  GOOD_SEC,
  LEARN_LATE_SEC,
  isRap,
  isUnscored,
  pendingNotes,
  pitchJudgement,
  recountTotals,
  resetTotals,
  singsNote,
  type BeatRange,
} from '../logic/judging';
import { MAX_INPUT_LATENCY_MS } from '../../pult/logic/clockSync';
import type { StageEngine } from './StageEngine';
import type { StagePlayer } from './types';

const HISTORY_BEATS = 4;
/** A pult's judgement on its way: sent in batches (`BATCH_MS` in usePult), then the network. */
const REMOTE_TRIP_SEC = 0.4;
/**
 * How long after a note the stage waits for a pult to judge it. The stage does not know the pult's
 * latency, so this is the highest one plus the timing window; a pult that is gone costs no more.
 */
const REMOTE_WAIT_SEC = MAX_INPUT_LATENCY_MS / 1000 + GOOD_SEC + REMOTE_TRIP_SEC;

type Judge = (p: StagePlayer, n: StageNote, kind: Judgement) => void;
export const inLoop = (loop: BeatRange | null, t: number) =>
  !loop || (t >= loop.from && t < loop.to);

/** The beat the sound was at that the player follows now (input latency removed): all judging uses it. */
export const judgedBeat = (e: StageEngine) =>
  e.beat - e.inputLatencyMs / 1000 / e.secPerBeat(Math.max(0, e.beat));

/**
 * Whether a player still has a note before `end` that can be played: its timing window, or for a
 * sung note its length, is not over once the input latency is removed. A pult's player has one
 * until the pult's judgement is here, at most `REMOTE_WAIT_SEC` after the note.
 */
export function judgingOpen(e: StageEngine, end: number): boolean {
  return e.players.some((p) => {
    const singing = p.instrument.view === 'pitch';
    // a loop starts over at its end, the song runs a beat on: imports round note ends a little past it
    const lastEnd = end + (e.loop ? 0 : 1) + 1e-6;
    let over = -Infinity;
    for (let i = p.missIdx; i < p.notes.length && p.notes[i].t < end; i++) {
      const n = p.notes[i];
      // sung notes are judged in order, so one held past that keeps the later ones open too
      if (singing && n.t + n.dur > lastEnd) return false;
      if (n.judged || isUnscored(n) || !inLoop(e.loop, n.t)) continue;
      if (!p.remoteId) return true;
      over = Math.max(over, singing ? n.t + n.dur : n.t);
      if ((e.beat - over) * e.secPerBeat(over) <= REMOTE_WAIT_SEC) return true;
    }
    return false;
  });
}

/**
 * Pitch view: credit the time sung on pitch (a rap note: at any pitch), judge notes once they are
 * over, keep the pitch trail. Freestyle notes go by unjudged.
 */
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
    if (n.judged || isUnscored(n) || beat >= n.t + n.dur) continue;
    if (singing && singsNote(pitch, n)) {
      // the mean deviation over the time held on pitch, weighted by that time
      const held = n.acc + beatsPassed;
      if (held > 0 && !isRap(n))
        n.cents = Math.round(
          ((n.cents ?? 0) * n.acc + centsOff(pitch, n.pitch) * beatsPassed) / held,
        );
      n.acc = held;
    }
  }
  while (p.missIdx < p.notes.length && beat >= p.notes[p.missIdx].t + p.notes[p.missIdx].dur) {
    const n = p.notes[p.missIdx++];
    if (!n.judged && !isUnscored(n) && inLoop(loop, n.t))
      judge(p, n, pitchJudgement(n.acc / n.dur));
  }
  trackVoice(p, beat);
}

/** Keeps the sung pitch trail of the last beats (also for a pult's player, judged on the pult). */
function trackVoice(p: StagePlayer, beat: number) {
  p.history.push({ beat, pitch: p.voice.singing ? p.voice.pitch : null });
  while (p.history.length && p.history[0].beat < beat - HISTORY_BEATS) p.history.shift();
}

/** Learn mode, pitch view: the song may go on once the player sings the awaited note. */
function startAwaitedNote(p: StagePlayer) {
  const n = p.pending[0];
  if (n && p.voice.singing && singsNote(p.voice.pitch, n)) n.started = true;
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

/** Practice and perform: notes that passed the timing window unplayed are misses; `beat` as hits are judged. */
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
 * Clears judgements in a beat range so it can be played again. A new loop pass (`newPass`) starts
 * the totals over, so score and accuracy show that pass; after a jump back they keep only what
 * comes before the range, so no note counts twice (#1622).
 */
export function resetRange(
  p: StagePlayer,
  from: number,
  to: number,
  restartBeat: number,
  newPass = false,
) {
  let cleared = false;
  for (const n of p.notes) {
    if (n.t >= from && n.t < to) {
      cleared ||= n.judged !== null;
      n.judged = null;
      n.acc = 0;
      n.started = false;
      delete n.cents;
    }
  }
  if (newPass) resetTotals(p.stats);
  else if (cleared) recountTotals(p.stats, p.notes);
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
    // learn mode stops the song at each note until it is sung, so there the clock itself counts
    const beat = e.mode === 'learn' ? e.beat : judgedBeat(e);
    advanceSinging(p, beat, beatsPassed, e.loop, e.judge);
  } else if (e.mode !== 'learn') advanceMisses(p, judgedBeat(e), e.secPerBeat, e.loop, e.judge);
  p.pending = pendingNotes(p.notes, e.loop, p.instrument.view === 'pitch');
}
