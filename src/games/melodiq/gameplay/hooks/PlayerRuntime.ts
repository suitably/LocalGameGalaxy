import React from 'react';
import { MicrophoneManager, type PitchResult } from '../../audio/MicrophoneManager';
import { microphoneFailureOf, type MicrophoneFailure } from '../../../../modules/audio';
import { WebRTCMicManager } from '../../audio/WebRTCMicManager';
import { type UserProfile } from '../../types';
import { RUNTIME_SINGER_VOLUME } from '../../logic/singerDefaults';
import { type RatingType } from '../ScoreDisplay';
import { type SungSegment } from '../PitchVisualizer';
import { type NoteScores } from '../logic/rewindScore';

/**
 * `PlayerRuntime` — Real-Time Multiplayer State Manager
 *
 * Manages the high-frequency runtime gameplay state for a single player
 * (either a local player using the host microphone or a remote player streaming via WebRTC).
 *
 * ## Local vs Remote Audio Routing
 * - If `isRemote` is `false`, instantiates a local `MicrophoneManager`.
 * - If `isRemote` is `true`, routes pitch queries to the global `WebRTCMicManager` using the remote client's `peerId`.
 *
 * ## Performance Throttling
 * Pitch detection algorithms are CPU-heavy. `getPitch()` enforces a throttle window of `PITCH_THROTTLE_MS` (~30fps)
 * by caching and returning the last calculated `PitchResult` instead of calling `autoCorrelate` on every animation frame.
 *
 * ## Rendering Optimization
 * To prevent React from re-rendering the DOM at 60fps during game loops:
 * - High-frequency updates (current pitch, sung line segments) are stored in standard React `RefObject`s (`pitchRef`, `segmentsRef`).
 * - These refs are read directly by the HTML5 Canvas in `PitchVisualizer.tsx`, bypassing React's virtual DOM diffing entirely.
 */
export class PlayerRuntime {
  // Local Mic
  public mic: MicrophoneManager | null = null;
  /** Why this singer's own microphone did not open; null while it works, or was never needed. */
  public micFailure: MicrophoneFailure | null = null;
  private micFailureListeners = new Set<() => void>();
  private micStarts = 0;

  // Remote Mic
  public webRtcManager?: WebRTCMicManager;
  public remotePeerId?: string;

  // Per-Track Scoring: `trackScores` is the sum of `noteScores` (host only, `logic/rewindScore.ts`)
  public noteScores: NoteScores = {};
  public trackScores: Record<number, number> = {};
  public score: number = 0; // Keeping for compatibility / total sum or caching

  // Stable refs for high-frequency updates without React renders
  public pitchRef: React.RefObject<PitchResult | null>;
  public segmentsRef: React.RefObject<Record<number, SungSegment[]>>;

  // Helper to track active segment for optimization - Per Track
  public activeSegments: Record<number, SungSegment | null> = {};

  // Combo Tracking
  public combo: number = 0;
  public maxCombo: number = 0;
  public lastHit: { rating: RatingType; score: number; timestamp: number } | null = null;

  // Duet: Current Track Index (0 = P1, 1 = P2)
  public trackIndex: number = 0;

  public config: UserProfile & {
    deviceId: string;
    volume?: number;
    muted?: boolean;
    latency?: number;
    isRemote?: boolean;
    hidePitch?: boolean;
    watchOnly?: boolean;
  };

  constructor(
    config: UserProfile & {
      deviceId?: string;
      volume?: number;
      muted?: number | boolean;
      latency?: number;
      isRemote?: boolean;
      hidePitch?: boolean;
      watchOnly?: boolean;
    },
    manager?: WebRTCMicManager,
  ) {
    this.config = {
      id: config.id,
      name: config.name,
      hue: config.hue,
      deviceId: config.deviceId || '', // Fallback to empty string if undefined
      volume: config.volume ?? RUNTIME_SINGER_VOLUME,
      muted: config.muted === 1 || config.muted === true,
      latency: config.latency ?? 0,
      isRemote: config.isRemote ?? false,
      hidePitch: config.hidePitch ?? false,
      ...(config.watchOnly ? { watchOnly: true } : {}),
    };
    this.pitchRef = { current: null };
    this.segmentsRef = { current: {} };
    // Initialize scores
    this.trackScores = { 0: 0, 1: 0 };

    if (this.config.isRemote && manager) {
      this.webRtcManager = manager;
      this.remotePeerId = this.config.deviceId; // For remote, deviceId is the peerId
    } else {
      this.mic = new MicrophoneManager();
    }
  }

  // Pitch caching for performance throttling
  private lastPitchTime: number = 0;
  private cachedPitch: PitchResult | null = null;
  private static PITCH_THROTTLE_MS = 33; // ~30fps for pitch detection

  /** The current pitch; a phone's carries its age (`ageMs`, see `logic/pitchFrames.ts`). */
  getPitch(): (PitchResult & { ageMs?: number }) | null {
    // A phone's pitch is only read, not detected: no throttle, so its age stays exact
    if (!this.mic && this.webRtcManager && this.remotePeerId) {
      return this.webRtcManager.getPitch(this.remotePeerId);
    }
    const now = performance.now();

    // Return cached pitch if within throttle window
    if (now - this.lastPitchTime < PlayerRuntime.PITCH_THROTTLE_MS) {
      return this.cachedPitch;
    }

    this.lastPitchTime = now;

    if (this.mic) {
      this.cachedPitch = this.mic.getPitch();
    } else if (this.webRtcManager && this.remotePeerId) {
      this.cachedPitch = this.webRtcManager.getPitch(this.remotePeerId);
    } else {
      this.cachedPitch = null;
    }

    return this.cachedPitch;
  }

  /** Opens this singer's own microphone; a failure is thrown and kept in `micFailure`. */
  async start(): Promise<void> {
    if (
      this.mic &&
      this.config.deviceId &&
      this.config.deviceId !== 'BOT' &&
      !this.config.isRemote
    ) {
      const run = ++this.micStarts;
      try {
        await this.mic.start(this.config.deviceId);
        this.setMicFailure(run, null);
      } catch (e) {
        this.setMicFailure(run, microphoneFailureOf(e));
        throw e;
      }
    }
  }

  private setMicFailure(run: number, failure: MicrophoneFailure | null): void {
    // An earlier start that ends late has nothing to say about the current one
    if (run !== this.micStarts || failure === this.micFailure) return;
    this.micFailure = failure;
    this.micFailureListeners.forEach((listener) => listener());
  }

  /** Calls `listener` whenever `micFailure` changes; returns the unsubscribe function. */
  onMicFailureChange(listener: () => void): () => void {
    this.micFailureListeners.add(listener);
    return () => void this.micFailureListeners.delete(listener);
  }

  async stop(): Promise<void> {
    if (this.mic) {
      await this.mic.stop();
    }
  }

  attachRemotePeer(manager: WebRTCMicManager, peerId: string) {
    this.webRtcManager = manager;
    this.remotePeerId = peerId;
    // Stop the local mic, also one that is still starting
    if (this.mic) {
      void this.mic.stop();
      this.mic = null; // Disable local mic effectively
    }
  }
}
