import { type PitchResult, computeRMS, detectPitch } from './AudioUtils';

export { type PitchResult };

/**
 * `MicrophoneManager` — Local Microphone Audio Capture & Pitch Detection
 *
 * Manages the complete lifecycle of microphone access and real-time pitch
 * analysis for local users.
 */
export class MicrophoneManager {
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaStream: MediaStream | null = null;
  private buffer: Float32Array<ArrayBuffer> | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  /** Software input gain (1 = unchanged); boosts quiet microphones before analysis. */
  private gain = 1;
  /** Removes the pending "resume on next tap" listeners, if any. */
  private disarmGestureResume: (() => void) | null = null;
  /** The `start()` still waiting for the microphone, so a second call does not open another one. */
  private pendingStart: Promise<void> | null = null;
  /** Counts `stop()` calls: a start that was waiting across one gives its stream back. */
  private stopCount = 0;

  constructor() {}

  public static async getDevices(): Promise<MediaDeviceInfo[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  /**
   * Opens the microphone. Safe against `stop()` while the permission or device is still pending:
   * the start then resolves without opening anything (check `isActive`).
   */
  public start(deviceId?: string, gain = this.gain): Promise<void> {
    if (this.audioContext) return Promise.resolve();
    this.gain = gain;
    if (this.pendingStart) return this.pendingStart;
    const pending = this.open(deviceId).finally(() => {
      if (this.pendingStart === pending) this.pendingStart = null;
    });
    this.pendingStart = pending;
    return pending;
  }

  private async open(deviceId?: string): Promise<void> {
    const stopsBefore = this.stopCount;
    let stream: MediaStream;
    try {
      const audioConstraints: MediaTrackConstraints = {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        autoGainControl: false,
        noiseSuppression: false,
      };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      } catch (constraintErr: unknown) {
        const isOverconstrained =
          constraintErr instanceof DOMException && constraintErr.name === 'OverconstrainedError';
        if (isOverconstrained && deviceId) {
          console.warn(
            `[MicrophoneManager] Device "${deviceId}" not found, falling back to default mic.`,
          );
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
          });
        } else {
          throw constraintErr;
        }
      }

      if (stopsBefore !== this.stopCount) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.mediaStream = stream;
      this.audioContext = new AudioContext({ latencyHint: 'interactive' });

      // A context made outside a tap starts suspended on many phones, and an analyser of a
      // suspended context only reads silence. resume() may stay pending until the next user
      // gesture, so it is never awaited: the next tap resumes it (also after an interruption).
      const context = this.audioContext;
      context.onstatechange = () => {
        if (context.state !== 'running' && context.state !== 'closed') this.resumeOnGesture();
      };
      if (context.state !== 'running') {
        void context.resume().catch(() => {});
        this.resumeOnGesture();
      }

      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 2048;

      this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.gainNode = this.audioContext.createGain();
      this.gainNode.gain.value = this.gain;
      this.source.connect(this.gainNode);
      this.gainNode.connect(this.analyser);

      this.buffer = new Float32Array(this.analyser.fftSize);
    } catch (err) {
      // A stopped start has nothing left to report
      if (stopsBefore !== this.stopCount) return;
      console.error('Error initializing microphone:', err);
      throw err;
    }
  }

  /** Resumes the context on the next tap / key press; the listeners remove themselves. */
  private resumeOnGesture(): void {
    if (this.disarmGestureResume || typeof window === 'undefined') return;
    const events = ['pointerdown', 'touchend', 'keydown'] as const;
    const onGesture = () => {
      const context = this.audioContext;
      if (!context || context.state === 'running' || context.state === 'closed') {
        this.disarmGestureResume?.();
        return;
      }
      context
        .resume()
        .then(() => {
          if (context.state === 'running') this.disarmGestureResume?.();
        })
        .catch(() => {});
    };
    events.forEach((type) => window.addEventListener(type, onGesture, true));
    this.disarmGestureResume = () => {
      events.forEach((type) => window.removeEventListener(type, onGesture, true));
      this.disarmGestureResume = null;
    };
  }

  public async stop(): Promise<void> {
    this.stopCount++;
    this.pendingStart = null;
    this.disarmGestureResume?.();
    this.mediaStream?.getTracks().forEach((track) => track.stop());
    const context = this.audioContext;
    // Cleared before the await: a start() during close() must open afresh, not return early
    this.mediaStream = null;
    this.audioContext = null;
    this.analyser = null;
    this.source = null;
    this.gainNode = null;
    this.buffer = null;
    if (context) {
      context.onstatechange = null;
      if (context.state !== 'closed') {
        try {
          await context.close();
        } catch (e) {
          console.warn('[MicrophoneManager] Error closing AudioContext:', e);
        }
      }
    }
  }

  /** Changes the input gain, also while running (e.g. from a settings slider). */
  public setGain(gain: number): void {
    this.gain = gain;
    if (this.gainNode) this.gainNode.gain.value = gain;
  }

  public get isActive(): boolean {
    return !!this.audioContext;
  }

  public get context(): AudioContext | null {
    return this.audioContext;
  }

  public getCurrentVolume(): number {
    if (!this.analyser || !this.buffer) return 0;
    this.analyser.getFloatTimeDomainData(this.buffer);
    return computeRMS(this.buffer);
  }

  public getPitch(): PitchResult | null {
    if (!this.analyser || !this.buffer || !this.audioContext) return null;
    this.analyser.getFloatTimeDomainData(this.buffer);
    return detectPitch(this.buffer, this.audioContext.sampleRate);
  }
}
