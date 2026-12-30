import { bpmAt, createAudioMap, type ScoreSong } from '../../../../modules/music-score';
import { firstNoteBeat, leadInBeat, noNotesAhead } from '../logic/seek';
import { judgingOpen } from './advance';
import { buildBandEvents } from './players';
import type { StageEngine } from './StageEngine';
import type { BandMode, StageRecording } from './types';

/** How far the recording may drift from the song clock before it is moved (scaled by speed). */
const RESEEK_SEC = 0.25;

/** Real seconds per beat at `beat`: the recording's tempo when one is attached, else the score's. */
export function secPerBeatAt(e: StageEngine, beat: number) {
  if (!e.song) return 0.5;
  const map = e.recording?.map;
  const from = Math.max(0, beat - 0.5);
  const recorded = map ? map.secAt(from + 1) - map.secAt(from) : 0;
  return (recorded > 0 ? recorded : 60 / bpmAt(e.song.tempoMap, beat)) / e.speed;
}

/** Score beat at the recording's 0:00 when its intro (sound before `startBeat`) covers the count-in, else null. */
export function introBeat(e: StageEngine): number | null {
  const at = e.recording?.map.beatAt(0);
  return at !== undefined && at <= e.startBeat - e.countIn ? at : null;
}

/** What the synth plays for the song; a recording's intro counts in by itself, so it gets no clicks. */
export function stageBandEvents(e: StageEngine, song: ScoreSong, mode: BandMode) {
  const clicks = introBeat(e) === null ? e.countIn : 0;
  return buildBandEvents(song, e.seats, mode, clicks, e.startBeat, e.drumOptions);
}

/** The stage waits for a recording that failed; one that is turned off is not missed (#2307). */
function loseRecording(e: StageEngine) {
  if (e.state !== 'playing' || !e.recordingAudible) return;
  e.recordingFailed = true;
  e.pause();
}

/** Puts `recording` in place of the band, or ends that; the song starts over when its start moves. */
export function attachRecording(e: StageEngine, recording: StageRecording | null) {
  const from = e.startBeat;
  e.recording?.pause();
  e.recording = recording;
  e.recordingFailed = false;
  if (recording) recording.onFailed = () => loseRecording(e);
  recording?.setVolume(e.recordingAudible ? 1 : 0);
  if (e.startBeat !== from || e.state === 'idle') e.reset();
  else e.emit();
}

/** Keeps the recording on the song clock: plays wherever it has sound (its intro too), waits with learn mode, seeks after loops. */
export function syncRecording(e: StageEngine) {
  const rec = e.recording;
  if (!rec) return;
  const target = rec.map.secAt(e.beat);
  const shouldPlay = e.state === 'playing' && !e.waitingFor && target >= 0 && target < rec.duration;
  if (!shouldPlay) rec.pause();
  else if (!rec.isPlaying() || Math.abs(rec.time() - target) > RESEEK_SEC * e.speed)
    rec.play(target, e.speed);
}

/** Stops what sounds, lets `place` move the playhead, and shows the new position. */
function jumpStage(e: StageEngine, place: () => void) {
  e.sound.stopAll();
  e.waitingFor = null;
  // idle shows the song's start, so a position that was picked needs a state that shows it
  if (e.state === 'done' || e.state === 'idle') e.state = 'paused';
  place();
  syncRecording(e);
  e.emit();
}

/** Whether a note of the run was judged yet: from then on, a jump or a new mode or speed makes it partial. */
export const runBegun = (e: StageEngine) => e.players.some((p) => p.stats.judged > 0);

/** Ends the loop: the song starts over at the count-in, unless a run is under way (#1621). */
export function leaveLoop(e: StageEngine) {
  const looped = !!e.loop;
  e.loop = null;
  if (looped && e.state !== 'playing' && !runBegun(e)) e.reset();
}

/** Moves the playhead to `beat`; a loop the target lies outside of ends. */
export function seekStage(e: StageEngine, beat: number, loopLeadBeats: number) {
  const song = e.song;
  if (!song || !e.players.length) return;
  const target = Math.min(song.end, Math.max(e.firstBeat, beat));
  // only a jump that comes before any judged or skipped note keeps the run whole
  const first = firstNoteBeat(e.players.map((p) => p.notes));
  if (runBegun(e) || first === null || target > first) e.partial = true;
  if (e.loop && (target >= e.loop.to || target < e.loop.from - loopLeadBeats)) e.loop = null;
  jumpStage(e, () => e.rewindTo(target, target));
}

/**
 * The "back" button: with a loop, back to the loop's start (with its lead-in), so the loop keeps
 * running; without one, `leadInSec` real seconds before the first note of any player.
 */
export function seekToFirstNote(e: StageEngine, leadInSec: number, loopLeadBeats: number) {
  const loop = e.loop;
  if (loop && e.song && e.players.length) {
    jumpStage(e, () => e.restartAt(loop.from));
    return;
  }
  const first = firstNoteBeat(e.players.map((p) => p.notes));
  if (first === null || !e.song) return;
  const map = e.recording?.map ?? createAudioMap(e.song, null);
  seekStage(e, leadInBeat(first, leadInSec * e.speed, map, e.firstBeat), loopLeadBeats);
}

/** Running without a loop, before the song's end, and every player is past their last note. */
export function nothingLeftToPlay(e: StageEngine) {
  const song = e.song;
  if (!song || e.loop || !e.players.length) return false;
  if (e.state !== 'playing' && e.state !== 'paused') return false;
  return (
    e.beat < song.end &&
    !judgingOpen(e, song.end) &&
    noNotesAhead(
      e.players.map((p) => p.notes),
      e.beat,
    )
  );
}

/** Skips the rest of the song once nobody has notes left: straight to the results. */
export function skipRest(e: StageEngine) {
  if (!nothingLeftToPlay(e)) return;
  e.beat = e.song?.end ?? e.beat;
  e.sound.stopAll();
  e.finish();
}

/** Loops sections `first..last` (bars, either order); null ends the loop. */
export function loopSections(e: StageEngine, first: number | null, last: number | null) {
  const [a, b] = [first, last].map((i) => (i === null ? undefined : e.sections[i]));
  if (!a || !b || e.mode === 'perform') {
    const had = e.loop;
    e.loop = null;
    // before the start, the playhead goes back to the count-in of bar 1
    if (had && e.state === 'idle') e.reset();
  } else {
    e.loop = { from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) };
    if (e.mode === 'learn') e.setMode('practice');
    if (e.state === 'done') e.reset();
    else e.restartAt(e.loop.from);
    e.partial = true;
  }
  e.emit();
}

/**
 * Leaves perform mode (which has no loop), slows down to `speed` and loops the bars `first..last`,
 * with the playhead on them instead of at the start of the song.
 */
export function practiseBars(e: StageEngine, first: number, last: number, speed: number) {
  e.setMode('practice');
  e.setSpeed(speed);
  loopSections(e, first, last);
}

/** Ends guided practice: the loop goes, the song plays on from where it is, at its speed. */
export function stopPractising(e: StageEngine) {
  loopSections(e, null, null);
}

/**
 * End of the loop: once its last notes are judged, tells the guided practice (which may move or end
 * the loop), then starts over. The part of a beat the song ran on for that shortens the lead-in, so
 * the pulse goes on.
 */
function passLoop(e: StageEngine) {
  if (!e.loop || judgingOpen(e, e.loop.to)) return;
  const ranOn = (e.beat - e.loop.to) % 1;
  e.onLoopPass?.(e);
  if (e.loop && e.state === 'playing') e.restartAt(e.loop.from, ranOn);
}

/** Past the end, once the last notes are judged: the loop starts over, the song (a beat later) is done. */
export function reachEnd(e: StageEngine) {
  if (e.loop) {
    if (e.beat >= e.loop.to) passLoop(e);
  } else if (e.song && e.beat >= e.song.end + 1 && !judgingOpen(e, e.song.end)) e.finish();
}

/**
 * The beat the player hears right now: sound (synth and recording alike) reaches the ears
 * `outputLatency` after the song clock schedules it, so the stage draws that much behind the
 * clock and notes cross the play line with their sound. Judging stays on the clock: the
 * tap-along input latency already holds this delay. Learn mode waits on the clock.
 */
export function heardBeat(e: StageEngine) {
  const latency = e.sound.outputLatency?.() ?? 0;
  if (e.state !== 'playing' || e.waitingFor || latency <= 0) return e.beat;
  return e.beat - latency / e.secPerBeat(Math.max(0, e.beat));
}
