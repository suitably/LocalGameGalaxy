import {
  drumLaneOf,
  drumMatchRank,
  drumVoiceOfKey,
  type DrumVoice,
} from '../../../../modules/music-score';
import { lowerBound, type StageNote } from '../logic/charts';
import { padLane } from '../logic/drumLanes';
import {
  centsOff,
  LEARN_EARLY_SEC,
  nearestOpenNote,
  pendingNotes,
  timingJudgement,
} from '../logic/judging';
import { inLoop, judgedBeat } from './advance';
import type { StageEngine } from './StageEngine';
import type { StagePlayer } from './types';

const PRESS_FLASH_MS = 160;

/**
 * Who played and when: the focused player now, or on a pult its player at the stage beat the
 * input was played. `silent` skips the sound.
 */
export interface PlayAt {
  player: StagePlayer | null;
  beat: number;
  silent: boolean;
}

/** Lights the played key, string or pad for a moment. */
export function flashLane(e: StageEngine, p: StagePlayer, lane: number) {
  p.pressed.add(lane);
  e.pictureChanged();
  setTimeout(() => {
    p.pressed.delete(lane);
    e.pictureChanged();
  }, PRESS_FLASH_MS);
}

/** The pitch a player sings now; a microphone that hears nothing new does not redraw the stage. */
export function showVoice(e: StageEngine, p: StagePlayer, pitch: number, singing: boolean) {
  if (p.voice.pitch === pitch && p.voice.singing === singing) return;
  p.voice = { pitch, singing };
  e.pictureChanged();
}

/** The focused player now, at the beat the sound was that they followed (input latency removed). */
export const focused = (e: StageEngine): PlayAt => ({
  player: e.focus,
  beat: judgedBeat(e),
  silent: false,
});

/**
 * A player played `lane` (MIDI key, string or drum lane). `cents`: how far off pitch a microphone
 * hit was; the judged note keeps it.
 */
export function playLane(
  e: StageEngine,
  lane: number,
  played?: DrumVoice,
  at: PlayAt = focused(e),
  cents?: number,
) {
  const p = at.player;
  if (!p) return;
  flashLane(e, p, lane);
  const view = p.instrument.view;
  if (!at.silent && view === 'drums') e.sound.playDrum(lane, 1);
  else if (!at.silent && view === 'keys') e.sound.playNote(p.instrument.kind, lane, 0.5, 1);
  if (e.state !== 'playing') return;
  if (e.mode === 'learn') return playLaneLearning(e, p, lane, played, at, cents);
  const found = nearestOpenNote(p.notes, lane, at.beat, e.secPerBeat(at.beat), played);
  const kind = found ? timingJudgement(found.deltaSec) : null;
  if (!found || !kind) return;
  if (!at.silent && view === 'strings')
    e.sound.playNote(
      p.instrument.kind,
      found.note.pitch,
      found.note.dur * e.secPerBeat(found.note.t),
      1,
    );
  // around a loop the player may play on: heard, but not part of the pass
  if (!inLoop(e.loop, found.note.t)) return;
  if (cents !== undefined) found.note.cents = cents;
  e.judge(p, found.note, kind);
}

function playLaneLearning(
  e: StageEngine,
  p: StagePlayer,
  lane: number,
  played: DrumVoice | undefined,
  at: PlayAt,
  cents: number | undefined,
) {
  const rank = (n: StageNote) => (played && n.drum ? drumMatchRank(played, n.drum) : 0);
  const onLane = p.pending.filter((n) => n.lane === lane);
  // Of the notes due at the same time, take the one that matches the played voice best.
  const target = onLane
    .filter((n) => n.t - onLane[0].t < 1e-6)
    .sort((x, y) => rank(x) - rank(y))[0];
  // late hits count until the song waits, and any hit on the lane while it waits
  const inTime =
    target &&
    (e.waitingFor === p || (target.t - at.beat) * e.secPerBeat(target.t) <= LEARN_EARLY_SEC);
  if (target && inTime) {
    if (!at.silent && p.instrument.view === 'strings')
      e.sound.playNote(p.instrument.kind, target.pitch, target.dur * e.secPerBeat(target.t), 1);
    if (cents !== undefined) target.cents = cents;
    e.judge(p, target, 'learn');
    p.pending = pendingNotes(p.notes, e.loop);
  } else if (e.waitingFor === p && p.pending[0]) {
    const s = p.stats.sections[e.sectionAt(p.pending[0].t)];
    if (s) s.errors++;
    p.fx.push({ kind: 'wrong', note: p.pending[0], lane });
  }
}

/**
 * A pitch from MIDI or microphone: a key, a drum lane, a string (the one the open note is on) or a
 * sung pitch. A fractional pitch (microphone) plays the nearest semitone and keeps its cents.
 */
export function playPitch(e: StageEngine, pitch: number, at: PlayAt = focused(e)) {
  const p = at.player;
  if (!p) return;
  const view = p.instrument.view;
  if (view === 'pitch') {
    showVoice(e, p, pitch, true);
    return;
  }
  const midi = Math.round(pitch);
  if (view === 'drums')
    return playLane(e, padLane(p.drumKit, drumLaneOf(midi)), drumVoiceOfKey(midi), at);
  const cents = Number.isInteger(pitch) ? undefined : centsOff(pitch, midi);
  if (view === 'keys') return playLane(e, midi, undefined, at, cents);
  const near = p.notes
    .slice(lowerBound(p.notes, at.beat - 1))
    .find((n) => !n.judged && n.pitch === midi && Math.abs(n.t - at.beat) < 1);
  playLane(e, near ? near.lane : -1, undefined, at, cents);
}
