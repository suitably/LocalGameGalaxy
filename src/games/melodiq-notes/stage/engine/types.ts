import type {
  AudioMap,
  InstrumentKind,
  ScorePart,
  ScoreSong,
} from '../../../../modules/music-score';
import type { PitchRange, StageNote, Judgement } from '../logic/charts';
import type { DrumKit } from '../logic/drumLanes';
import type { StageInstrument } from '../logic/instruments';
import type { PlayerStats } from '../logic/judging';

export type StageMode = 'learn' | 'practice' | 'perform';
export type PlayState = 'idle' | 'playing' | 'paused' | 'done';
/** One person on this screen: the part they play and the instrument it is shown as. */
export interface PlayerSeat {
  partId: string;
  inst: InstrumentKind;
  /** Set when the player plays on their own device (a pult) instead of this screen. */
  remoteId?: string;
  /** The pult's player name. */
  name?: string;
  /** The player picked part or view in the players panel; automatic choices leave it alone. */
  chosen?: boolean;
}

/**
 * What the synth plays besides the players when there is no recording:
 * every part (the players' too, as a guide), only the parts nobody plays, or nothing.
 */
export type BandMode = 'all' | 'others' | 'none';

interface FxEvent {
  kind: Judgement | 'wrong';
  note: StageNote;
  /** Lane that was played (differs from the note's lane for a wrong note). */
  lane: number;
}

export interface StagePlayer {
  no: number;
  /** Pult id when this player plays on their own device; the pult judges them, not the stage. */
  remoteId?: string;
  name?: string;
  /** Did not play the whole run: sat down mid-song, or on a pult that restarted. Not kept (#1624). */
  partial?: boolean;
  part: ScorePart;
  instrument: StageInstrument;
  notes: StageNote[];
  range: PitchRange;
  /** C of the octave the computer keyboard (A–K) plays on the keys view. */
  octaveBase: number;
  maxDur: number;
  stats: PlayerStats;
  pending: StageNote[];
  missIdx: number;
  /** Judgements since the renderer last looked; it drains this list. */
  fx: FxEvent[];
  /** Lanes recently played, for key/string/pad flashes. */
  pressed: Set<number>;
  /** Recent sung pitch per beat (pitch view). */
  history: { beat: number; pitch: number | null }[];
  voice: { pitch: number; singing: boolean };
  /** Drum view: the pads shown and the display-only notes (#571). */
  drumKit?: DrumKit;
}

/** Sound output the engine drives; the browser implementation wraps an AudioContext. */
export interface StageSound {
  /** Seconds on the audio clock. */
  now(): number;
  playNote(inst: InstrumentKind, midi: number, durationSec: number, volume: number): void;
  playDrum(lane: number, volume: number): void;
  click(accent: boolean): void;
  /** A louder click at `perfMs` (`performance.now()` time), for tap-along calibration. */
  clickAt?(perfMs: number, accent: boolean): void;
  /** Seconds from scheduling a sound to hearing it (output device and buffers); 0 when unknown. */
  outputLatency?(): number;
  stopAll(): void;
}

/** No sound at all: the engine before a sound is attached, and in tests. */
export const SILENT_SOUND: StageSound = {
  now: () => 0,
  playNote: () => {},
  playDrum: () => {},
  click: () => {},
  stopAll: () => {},
};

/** A recording that replaces the synthesised band, mapped to the score by bar marks. */
export interface StageRecording {
  map: AudioMap;
  /** First beat the recording has (bars before it are an intro it lacks and are not played); 0 when absent. */
  startBeat?: number;
  duration: number;
  time(): number;
  isPlaying(): boolean;
  play(fromSec: number, rate: number): void;
  pause(): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  /** Set by the engine; called when the recording should sound but cannot be loaded or played. */
  onFailed?: () => void;
}

export interface BandEvent {
  t: number;
  kind: 'click' | 'note' | 'drum';
  inst?: InstrumentKind;
  midi?: number;
  dur?: number;
  lane?: number;
  accent?: boolean;
}

export interface PlayerResult {
  no: number;
  partName: string;
  inst: InstrumentKind;
  accuracy: number;
  stars: number;
  score: number;
  maxCombo: number;
  /** See `StagePlayer.partial`. */
  partial: boolean;
}

export type { ScoreSong };
