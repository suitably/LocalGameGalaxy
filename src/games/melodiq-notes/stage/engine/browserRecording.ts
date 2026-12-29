import {
  ALIGN_SAMPLE_RATE,
  alignRecording,
  createAudioMap,
  firstRecordedBeat,
  type AlignProgress,
  type AlignResult,
  type BarMark,
  type ScoreSong,
} from '../../../../modules/music-score';
import { watchMediaSilence } from '../../../../lib/companion/mediaSilence';
import type { StageRecording } from './types';

/**
 * A recording played through an <audio> element, which keeps the pitch when the
 * tempo is slowed down. Mapped to the score by bar marks (or score tempo + offset).
 */
export function createElementRecording(
  url: string,
  song: ScoreSong,
  marks: BarMark[] | null,
  offsetSec: number,
) {
  const el = new Audio();
  el.preload = 'auto';
  el.crossOrigin = 'anonymous';
  el.src = url;
  el.preservesPitch = true;
  let playing = false;
  // `failed` stays silent until the stage stops it; only then does the next play() load it again,
  // or a song with a muted recording would ask for it on every frame
  let source: 'ok' | 'failed' | 'reload' = 'ok';
  const fail = () => {
    if (source !== 'ok') return;
    source = playing ? 'failed' : 'reload';
    if (!playing) return;
    el.pause();
    recording.onFailed?.();
  };
  const stop = () => {
    playing = false;
    if (source === 'failed') source = 'reload';
    el.pause();
  };
  const recording: StageRecording & { element: HTMLAudioElement } = {
    element: el,
    map: createAudioMap(song, marks, offsetSec),
    startBeat: firstRecordedBeat(marks),
    get duration() {
      return Number.isFinite(el.duration) ? el.duration : Infinity;
    },
    time: () => el.currentTime,
    // the stage's clock follows a recording that plays: a failed one must not hold it
    isPlaying: () => playing && source !== 'failed',
    play(fromSec, rate) {
      if (source === 'failed') return;
      if (source === 'reload') el.load();
      source = 'ok';
      el.currentTime = Math.max(0, fromSec);
      el.playbackRate = rate;
      playing = true;
      el.play().catch((e: unknown) => {
        const name = (e as { name?: unknown } | null)?.name;
        // interrupted, or the browser wants a tap first: the next frame tries again
        if (name === 'AbortError' || name === 'NotAllowedError') playing = false;
        else fail();
      });
    },
    pause() {
      if (!playing) return;
      stop();
    },
    setRate: (rate) => {
      el.playbackRate = rate;
    },
    setVolume: (volume) => {
      el.volume = volume;
      if (source === 'ok') return;
      // turned on again: missed from now on; turned off: the stage does not wait for it once more
      if (volume > 0) stop();
      else source = 'failed';
    },
  };
  el.addEventListener('error', fail);
  watchMediaSilence(el, fail);
  return recording;
}

/** Decodes the recording, resamples it to mono at ALIGN_SAMPLE_RATE and aligns it to the score. */
export async function alignRecordingInBrowser(
  data: ArrayBuffer,
  song: ScoreSong,
  onProgress?: AlignProgress,
): Promise<AlignResult> {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(data);
    const offline = new OfflineAudioContext(
      1,
      Math.ceil(decoded.duration * ALIGN_SAMPLE_RATE),
      ALIGN_SAMPLE_RATE,
    );
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const mono = (await offline.startRendering()).getChannelData(0);
    return await alignRecording(song, mono, async (stage, fraction) => {
      onProgress?.(stage, fraction);
      await new Promise((r) => setTimeout(r, 0));
    });
  } finally {
    void ctx.close();
  }
}
