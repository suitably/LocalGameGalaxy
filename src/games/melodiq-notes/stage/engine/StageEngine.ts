import type { ScoreSong } from '../../../../modules/music-score';
import { lowerBound, type Judgement, type StageNote } from '../logic/charts';
import { recordJudgement, type BeatRange } from '../logic/judging';
import { buildSections, sectionIndexAt, type Section } from '../logic/sections';
import { advancePlayer, learnWait, resetRange } from './advance';
import { focused, playLane, playPitch } from './input';
import {
  attachRecording,
  introBeat,
  leaveLoop,
  loopSections,
  reachEnd,
  runBegun,
  secPerBeatAt,
  seekStage,
  seekToFirstNote,
  skipRest,
  stageBandEvents,
  syncRecording,
} from './transport';
import { defaultSeats, nextSeat, playersFor, switchToDrums } from './players';
import type { TxtLyrics } from '../logic/vocalLane';
import {
  SILENT_SOUND as SILENT,
  type BandEvent,
  type BandMode,
  type PlayerSeat,
  type PlayState,
  type StageMode,
  type StagePlayer,
  type StageRecording,
  type StageSound,
} from './types';

const BAND_VOLUME = 0.45;
const LOOP_LEAD_BEATS = 2;
const SYNC_SNAP_BEATS = 0.5;

/** The stage: song, players, clock, band and judging. Framework-free; React subscribes via `subscribe`. */
export class StageEngine {
  song: ScoreSong | null = null;
  sections: Section[] = [];
  seats: PlayerSeat[] = [];
  players: StagePlayer[] = [];
  focus: StagePlayer | null = null;
  mode: StageMode = 'learn';
  speed = 1;
  band: BandMode = 'others';
  /** With a recording, it replaces the band; this mutes it. */
  recordingAudible = true;
  state: PlayState = 'idle';
  /** Drum lanes: percussion judged or display-only (#571); a pult merges the toms on one pad. */
  drumOptions = { judgePercussion: false, mergeToms: false };
  /** How late input on this screen arrives after the sound it follows (tap-along), ms. */
  inputLatencyMs = 0;
  onTap: ((localMs: number) => void) | null = null;
  /** Called once per loop pass, before the loop starts over (guided practice, #638). */
  onLoopPass: ((engine: StageEngine) => void) | null = null;
  beat = 0;
  countIn = 4;
  loop: BeatRange | null = null;
  /**
   * The run since the last reset did not play the whole song at one mode and speed: a loop, a jump
   * past notes or back, or a change of mode or speed. Such a run is not kept (#899).
   */
  partial = false;
  waitingFor: StagePlayer | null = null;
  /** Grows whenever notes become playable again (start over, jump, loop pass); pults judge for one pass. */
  pass = 0;
  recording: StageRecording | null = null;
  /** The stage is paused because its recording did not load; starting again tries once more (#2307). */
  recordingFailed = false;
  /** Lyrics from the song folder's karaoke `.txt` when the score has no vocal part (vocal lane). */
  lyrics: TxtLyrics | null = null;
  private bandEvents: BandEvent[] = [];
  private bandIdx = 0;
  private listeners = new Set<() => void>();
  private version = 0;
  private liveListeners = new Set<() => void>();
  private liveVersion = 0;

  sound: StageSound;

  constructor(sound: StageSound = SILENT) {
    this.sound = sound;
  }

  /** Swaps the sound output (the browser one is created and closed with the mounted stage). */
  attachSound(sound: StageSound | null) {
    this.sound.stopAll();
    this.sound = sound ?? SILENT;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;

  /**
   * Progress while playing (position, section results, what learn mode waits for).
   * Only the small views that show it subscribe, so the page itself re-renders on
   * real changes (start, pause, song, players) and not several times per second.
   */
  subscribeLive = (fn: () => void) => {
    this.liveListeners.add(fn);
    return () => this.liveListeners.delete(fn);
  };
  getLiveVersion = () => this.liveVersion;
  notifyLive() {
    this.liveVersion++;
    this.liveListeners.forEach((fn) => fn());
  }

  emit() {
    this.version++;
    this.listeners.forEach((fn) => fn());
    this.notifyLive();
  }

  loadSong(song: ScoreSong, seats?: PlayerSeat[]) {
    this.song = song;
    this.sections = buildSections(song);
    this.seats = seats ?? defaultSeats(song);
    this.loop = null;
    this.reset();
  }

  /** Adds a player on a part nobody plays yet (up to four). */
  addPlayer() {
    const seat = this.song && nextSeat(this.song, this.seats);
    if (!seat) return;
    this.seats = [...this.seats, seat];
    this.reset();
  }

  removePlayer(index: number) {
    if (this.seats.length <= 1) return;
    this.seats = this.seats.filter((_, i) => i !== index);
    this.reset();
  }

  /** Changes which part a player plays, or the instrument it is shown as. */
  setSeat(index: number, change: Partial<PlayerSeat>) {
    const seat = this.seats[index];
    const part = change.partId && this.song?.parts.find((p) => p.id === change.partId);
    if (!seat) return;
    // a new part brings its own instrument unless one is chosen at the same time
    const inst = change.inst ?? (part ? part.guess : seat.inst);
    this.seats = this.seats.map((s, i) => (i === index ? { ...s, ...change, inst } : s));
    this.reset();
  }

  /**
   * A note on the drum channel: the focused player switches to the drum view (#601). Only before
   * playing, since a new seat restarts the count-in; never over the player's own choice.
   */
  autoDrumView() {
    switchToDrums(this);
  }

  /** Back to the count-in with fresh players; keeps song, seats and loop. */
  reset() {
    this.sound.stopAll();
    this.recording?.pause();
    this.state = 'idle';
    this.recordingFailed = false;
    this.partial = false;
    this.pass++;
    if (!this.song) return this.emit();
    this.players = playersFor(this, this.song);
    this.focus = this.players.find((p) => !p.remoteId) ?? null;
    if (this.mode === 'learn' && this.players.length > 1) this.mode = 'practice';
    this.countIn = Math.min(6, Math.max(2, this.song.measureLengths[0] ?? 4));
    this.bandEvents = stageBandEvents(this, this.song, this.band);
    this.bandIdx = 0;
    this.beat = this.firstBeat;
    this.waitingFor = null;
    if (this.loop) this.restartAt(this.loop.from);
    this.emit();
  }

  /** Learn mode waits for its player, so it is for practising alone. */
  setMode(mode: StageMode) {
    if (mode !== this.mode && runBegun(this)) this.partial = true;
    this.mode = mode === 'learn' && this.players.length > 1 ? 'practice' : mode;
    if (mode === 'perform') {
      this.setSpeed(1);
      leaveLoop(this);
    } else if (mode === 'practice' && this.speed === 1) this.setSpeed(0.75);
    this.emit();
  }

  setSpeed(speed: number) {
    if (speed !== this.speed && runBegun(this)) this.partial = true;
    this.speed = speed;
    this.recording?.setRate(speed);
    this.emit();
  }

  /** What the synth plays; takes effect at once, also mid-song. */
  setBand(mode: BandMode) {
    this.band = mode;
    if (this.song) {
      this.bandEvents = stageBandEvents(this, this.song, mode);
      this.bandIdx = lowerBound(this.bandEvents, this.beat);
    }
    this.emit();
  }

  setRecordingAudible(on: boolean) {
    this.recordingAudible = on;
    this.recording?.setVolume(on ? 1 : 0);
    this.emit();
  }

  /** First beat that is played: with a recording, its first bar (an intro it lacks is left out). */
  get startBeat() {
    return this.recording?.startBeat ?? 0;
  }

  /** Where the song starts: the recording's 0:00 when its intro replaces the count-in, else the count-in. */
  get firstBeat() {
    return introBeat(this) ?? this.startBeat - this.countIn;
  }

  setLyrics(lyrics: TxtLyrics | null) {
    this.lyrics = lyrics;
  }

  setRecording(recording: StageRecording | null) {
    attachRecording(this, recording);
  }

  /** Keys, MIDI and microphone of this screen only ever drive a player on this screen. */
  setFocus(player: StagePlayer) {
    if (player.remoteId) return;
    this.focus = player;
    this.emit();
  }

  focusNext() {
    const local = this.players.filter((p) => !p.remoteId);
    if (local.length < 2 || !this.focus) return;
    this.setFocus(local[(local.indexOf(this.focus) + 1) % local.length]);
  }

  /** Loops sections `first..last` (bars); null ends the loop. */
  setLoop(first: number | null, last: number | null = first) {
    loopSections(this, first, last);
  }

  start() {
    if (!this.song || !this.players.length) return;
    if (this.state === 'done') this.reset();
    this.state = 'playing';
    this.recordingFailed = false;
    this.emit();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.recording?.pause();
    this.sound.stopAll();
    this.emit();
  }

  /** Real seconds per beat at `beat`: the recording's tempo when one is attached, else the score's. */
  secPerBeat = (beat: number) => secPerBeatAt(this, beat);
  sectionAt = (beat: number) => sectionIndexAt(this.sections, beat);

  /** Advances the song by `dt` seconds of real time. */
  tick(dt: number) {
    if (!this.song || this.state !== 'playing') return;
    const { beat: before, pass } = this;
    const awaited = this.waitingFor?.pending[0];
    let next = this.beat + dt / this.secPerBeat(Math.max(0, this.beat));
    const rec = this.recording;
    if (rec?.isPlaying()) {
      const heard = rec.map.beatAt(rec.time());
      if (Math.abs(heard - next) < SYNC_SNAP_BEATS) next += (heard - next) * 0.25;
    }
    next = learnWait(this, next);
    this.playBand(next);
    this.beat = next;
    for (const p of this.players) advancePlayer(this, p, this.beat - before);
    reachEnd(this);
    syncRecording(this);
    if (
      this.pass !== pass ||
      this.waitingFor?.pending[0] !== awaited ||
      this.sectionAt(Math.max(0, before)) !== this.sectionAt(Math.max(0, this.beat))
    )
      this.notifyLive();
  }

  private playBand(until: number) {
    while (this.bandIdx < this.bandEvents.length && this.bandEvents[this.bandIdx].t <= until) {
      const e = this.bandEvents[this.bandIdx++];
      if (e.kind === 'click') this.sound.click(!!e.accent);
      else if (this.recording || (this.loop && (e.t < this.loop.from || e.t >= this.loop.to)))
        continue;
      else if (e.kind === 'drum') this.sound.playDrum(e.lane ?? 1, BAND_VOLUME);
      else
        this.sound.playNote(
          e.inst ?? 'keyboard',
          e.midi ?? 60,
          (e.dur ?? 1) * this.secPerBeat(e.t),
          BAND_VOLUME,
        );
    }
  }

  /** Rewinds to a lead-in before `from` (loop restart), `into` beats of it already over. */
  restartAt(from: number, into = 0) {
    this.rewindTo(from - Math.min(LOOP_LEAD_BEATS, this.countIn) + into, from);
  }

  /** Puts the playhead on `beat`, everything from `from` playable again; a loop pass resets totals. */
  rewindTo(beat: number, from: number) {
    const to = this.loop?.to ?? this.song?.end ?? 0;
    this.beat = beat;
    this.pass++;
    const first = this.sectionAt(from);
    for (const p of this.players) {
      resetRange(p, from, to, this.beat, !!this.loop);
      for (let s = first; s < this.sections.length && this.sections[s].from < to; s++)
        p.stats.sections[s] = { weight: 0, count: 0, errors: 0 };
    }
    this.bandIdx = lowerBound(this.bandEvents, this.beat);
  }

  /** Jumps to `beat` (the timeline bar); earlier notes are skipped, later ones can be played. */
  seekTo(beat: number) {
    seekStage(this, beat, LOOP_LEAD_BEATS);
  }

  /** Skips the rest of the song once nobody has notes left: straight to the results. */
  skipToEnd() {
    skipRest(this);
  }

  /** Back to the loop's start, or without a loop to `leadInSec` real seconds before the first note. */
  jumpToFirstNote(leadInSec: number) {
    seekToFirstNote(this, leadInSec, LOOP_LEAD_BEATS);
  }

  /** Records a judgement and queues it for the renderer's effects. */
  judge = (p: StagePlayer, n: StageNote, kind: Judgement) => {
    n.judged = kind;
    recordJudgement(p.stats, this.sectionAt(n.t), kind);
    p.fx.push({ kind, note: n, lane: n.lane });
  };

  /** The focused player played `lane` (MIDI key, string, drum lane). */
  hit(lane: number) {
    playLane(this, lane);
    this.onTap?.(performance.now());
  }

  /** A pitch from MIDI or microphone, mapped to what the focused player's instrument plays; `silent` plays no sound. */
  hitPitch(midi: number, silent = false) {
    playPitch(this, midi, { ...focused(this), silent });
    this.onTap?.(performance.now());
  }

  /** The focused player's sung pitch (MIDI, fractional) and whether they are singing. */
  setVoice(pitch: number, singing: boolean) {
    if (singing && this.focus && !this.focus.voice.singing) this.onTap?.(performance.now());
    if (this.focus) this.focus.voice = { pitch, singing };
  }

  /** Input latency (calibrated), a listener for every hit or sung onset (tap-along), loop passes. */
  configureInput(change: Partial<Pick<StageEngine, 'inputLatencyMs' | 'onTap' | 'onLoopPass'>>) {
    Object.assign(this, change);
  }

  finish() {
    this.state = 'done';
    this.recording?.pause();
    this.emit();
  }
}
