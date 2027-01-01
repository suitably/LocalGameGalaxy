/**
 * The stage engine on a pult: one player, judged here, on the stage's clock [ID: GAME-MELODIQ-NOTES-PULT-ENGINE]
 *
 * Plays the part the stage sent (`loadChart`) and follows the stage's transport (`applyClock`)
 * instead of running its own: no band, no count-in of its own, seeks and loops come from the
 * stage. The whole part runs `inputLatencyMs` behind the stage clock (tap-along calibration: how
 * late the player hears the stage and how late their input arrives), so the notes cross the line
 * when the player hears them and input is judged against that. Network delay never enters the
 * judging: input is stamped here, only the clock offset (clockSync) depends on the network.
 * The judgements are collected for the stage (`takeBatch`).
 */
import { drumLaneOf } from '../../../modules/music-score';
import { advanceMisses, advanceSinging } from '../stage/engine/advance';
import { playLane, playPitch, showVoice, type PlayAt } from '../stage/engine/input';
import { StageEngine } from '../stage/engine/StageEngine';
import type { StageSound } from '../stage/engine/types';
import { lowerBound } from '../stage/logic/charts';
import { padLane } from '../stage/logic/drumLanes';
import { pendingNotes } from '../stage/logic/judging';
import { toStageTime } from './logic/clockSync';
import type { JudgedMark, PultInput, PultScore, StageClock } from './logic/protocol';
import { unpackChart, type PackedChart } from './logic/pultSong';
import { scoreOf } from './logic/remoteHits';
import { followBeat, REWIND_BEATS, stageBeatAt } from './logic/stageClock';

/** The sung pitch goes to the stage at most this often. */
const VOICE_EVERY_MS = 80;

export class PultEngine extends StageEngine {
  songKey: string | null = null;
  clock: StageClock | null = null;
  /** Stage time − local time (ms), from clockSync; null until measured. */
  offset: number | null = null;
  /** What the player played, for the stage's display. */
  onInput: ((input: PultInput) => void) | null = null;
  private marks: JudgedMark[] = [];
  /** Tells the stage a restarted page (whose `seq` begins again) from a late batch. */
  private readonly session = Math.random().toString(36).slice(2);
  private seq = 0;
  /** Learn mode: notes before this beat were played before this page started. */
  private playedUntil = -Infinity;
  /** The stage's pass this pult's notes and marks belong to. */
  private stagePass: number | undefined;
  private lastVoice = { at: -Infinity, singing: false };
  private rate = 2;
  private now: () => number;

  constructor(sound?: StageSound, now: () => number = () => performance.now()) {
    super(sound);
    this.now = now;
    this.band = 'none';
    // a phone has room for four pads plus the kick: one tom pad, no percussion pad (#571)
    this.drumOptions = { judgePercussion: false, mergeToms: true };
    const judge = this.judge;
    this.judge = (p, n, kind) => {
      judge(p, n, kind);
      this.marks.push([n.id, kind]);
    };
  }

  setOffset(offset: number | null) {
    this.offset = offset;
  }

  setOnInput(fn: ((input: PultInput) => void) | null) {
    this.onInput = fn;
  }

  /** The stage's tempo (last one while paused); the score's own does not know the recording or the speed. */
  secPerBeat = () => 1 / this.rate;

  /** The part this pult plays; the stage builds the same chart for its seat. */
  /** The stage assigns this device's part and view, so a drum kit does not switch it here. */
  override autoDrumView() {}

  loadChart(chart: PackedChart, inst = chart.part.guess, open?: number) {
    this.songKey = chart.songKey;
    this.marks = [];
    // mid-song the part starts at the stage's beat, not with everything before it missed
    this.stagePass = undefined;
    this.loadSong(unpackChart(chart), [{ partId: chart.part.id, inst }]);
    this.playedUntil = open ?? -Infinity;
    this.skipPlayed();
    if (this.clock) this.applyClock(this.clock);
  }

  private skipPlayed() {
    for (const p of this.players)
      for (const n of p.notes) if (n.t < this.playedUntil) n.judged = 'learn';
  }

  /** Bars before the stage's recording are left out here too, so both sides play the same notes. */
  get startBeat() {
    return this.clock?.startBeat ?? 0;
  }

  /** The stage's latest transport; in learn mode the stage waits until this pult's judgement arrives. */
  applyClock(clock: StageClock) {
    const from = this.startBeat;
    this.clock = clock;
    if (clock.rate > 0) this.rate = clock.rate;
    if (clock.songKey !== this.songKey || !this.song) return;
    this.mode = clock.mode;
    this.loop = clock.loop;
    if (from !== clock.startBeat) {
      this.reset();
      this.skipPlayed();
    } else if (clock.play === this.state) return;
    // back to the start (or a new round after the end): fresh notes and score, like the stage
    else if (clock.play === 'idle' || this.state === 'done') this.reset();
    if (clock.play === 'idle' || clock.play === this.state) return;
    this.state = clock.play;
    this.emit();
  }

  /** The stage time this player hears and plays to now. */
  private stageNow() {
    return this.offset === null ? null : toStageTime(this.now(), this.offset, this.inputLatencyMs);
  }

  tick(dt: number) {
    const clock = this.clock;
    const stageNow = this.stageNow();
    if (!this.song || !clock || stageNow === null || clock.songKey !== this.songKey) return;
    const target = stageBeatAt(clock, stageNow);
    const shown = this.beat;
    if (clock.pass !== this.stagePass) {
      // the stage started a pass over or jumped: go there without judging what lies between. Notes
      // count from the stage's new beat, which this pult reaches later (latency) or is already past
      // (network); a pult that joins has no pass yet and starts with what it hears now
      const from = this.stagePass === undefined ? target : clock.beat;
      if (this.stagePass !== undefined) this.playedUntil = -Infinity;
      this.stagePass = clock.pass;
      this.marks = [];
      this.rewindTo(target, from);
      for (const p of this.players) p.missIdx = lowerBound(p.notes, from);
      this.pictureChanged();
    } else if (target < this.beat - REWIND_BEATS) this.rewindTo(target, target);
    if (this.state !== 'playing') {
      if (target !== shown) this.pictureChanged();
      this.beat = target;
      return;
    }
    const before = this.beat;
    this.beat = followBeat(this.beat, target, dt, clock.rate);
    for (const p of this.players) {
      if (p.instrument.view === 'pitch')
        advanceSinging(p, this.beat, Math.max(0, this.beat - before), this.loop, this.judge);
      else if (this.mode !== 'learn')
        advanceMisses(p, this.beat, this.secPerBeat, this.loop, this.judge);
      p.pending = pendingNotes(p.notes, this.loop, p.instrument.view === 'pitch');
    }
  }

  /** Who played and when: the stage beat of the moment the player played, latency removed. */
  private inputAt(): PlayAt {
    const clock = this.clock;
    const stageNow = this.stageNow();
    const beat =
      clock && stageNow !== null && clock.songKey === this.songKey
        ? stageBeatAt(clock, stageNow)
        : this.beat;
    return { player: this.focus, beat, silent: false };
  }

  hit(lane: number) {
    playLane(this, lane, undefined, this.inputAt());
    this.onTap?.(this.now());
    this.onInput?.({ kind: 'lane', lane });
  }

  hitPitch(midi: number, silent = false) {
    const focus = this.focus;
    const view = focus?.instrument.view;
    playPitch(this, midi, { ...this.inputAt(), silent });
    this.onTap?.(this.now());
    if (view === 'keys') this.onInput?.({ kind: 'lane', lane: midi });
    else if (view === 'drums')
      this.onInput?.({ kind: 'lane', lane: padLane(focus?.drumKit, drumLaneOf(midi)) });
  }

  setVoice(pitch: number, singing: boolean) {
    if (singing && this.focus && !this.focus.voice.singing) this.onTap?.(this.now());
    if (this.focus) showVoice(this, this.focus, pitch, singing);
    const now = this.now();
    if (singing === this.lastVoice.singing && now - this.lastVoice.at < VOICE_EVERY_MS) return;
    this.lastVoice = { at: now, singing };
    this.onInput?.({ kind: 'voice', pitch: singing ? pitch : null });
  }

  /** Judgements since the last call plus the totals, or null when nothing was judged. */
  takeBatch(): {
    session: string;
    seq: number;
    pass?: number;
    marks: JudgedMark[];
    score: PultScore;
  } | null {
    const p = this.players[0];
    if (!p || !this.marks.length) return null;
    const marks = this.marks;
    this.marks = [];
    const { session, stagePass: pass } = this;
    return { session, seq: ++this.seq, pass, marks, score: scoreOf(p.stats) };
  }
}
