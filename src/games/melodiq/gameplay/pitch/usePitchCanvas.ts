import { useEffect, useRef, type RefObject } from 'react';
import { canvasDpr, onPictureLost } from '../../../../lib/canvasPicture';
import type { PitchResult } from '../../audio/MicrophoneManager';
import type { Note } from '../../logic/songVocals';
import type { SungSegment } from '../PitchVisualizer';
import {
  interpolateAudioTime,
  nextOctaveShift,
  octaveTargetPitch,
  resolveDisplayedPitch,
  type AudioClock,
} from '../logic/pitchLayout';
import {
  drawCursor,
  drawGrid,
  drawNotes,
  drawOverlays,
  drawParticles,
  type Particle,
  type StageMetrics,
} from './drawPitchStage';
import type { PitchColors } from './pitchColors';

export interface PitchCanvasOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** The song clock: an audio element or its stand-in (`timeProxyRef`). */
  audioRef: RefObject<HTMLAudioElement | null>;
  currentPitchRef: RefObject<PitchResult | null>;
  sungSegmentsRef: RefObject<Record<number, SungSegment[]>>;
  bpm: number;
  gap: number;
  notes: readonly Note[];
  dimensions: { width: number; height: number };
  centerPitch: number;
  noteHeight: number;
  scale: number;
  trackIndex: number;
  colors: PitchColors;
  showNoteLabels: boolean;
  showDebugOverlay: boolean;
  label: string | undefined;
  /** Nobody sees the canvas: no frames at all. */
  hidden: boolean;
}

/** Draws a singer's pitch lane: every frame while the song plays, in a pause only what is new (#2596). */
export function usePitchCanvas({
  canvasRef,
  audioRef,
  currentPitchRef,
  sungSegmentsRef,
  bpm,
  gap,
  notes,
  dimensions,
  centerPitch,
  noteHeight,
  scale,
  trackIndex,
  colors,
  showNoteLabels,
  showDebugOverlay,
  label,
  hidden,
}: PitchCanvasOptions) {
  const particlesRef = useRef<Particle[]>([]);
  const clockRef = useRef<AudioClock>({ lastAudioTime: 0, lastRealTime: 0 });
  const octaveShiftRef = useRef(0);
  const lastValidPitchRef = useRef(-1);
  const lastValidTimeRef = useRef(0);

  // The parent may pass a new ref object literal every render; the loop reads the latest.
  const latestRef = useRef({ currentPitchRef, sungSegmentsRef });
  useEffect(() => {
    latestRef.current = { currentPitchRef, sungSegmentsRef };
  }, [currentPitchRef, sungSegmentsRef]);

  // High-DPI backing store, then the requestAnimationFrame render loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: true });
    if (hidden || !canvas || !ctx) return;

    const dpr = canvasDpr();
    const pixelWidth = Math.round(dimensions.width * dpr);
    const pixelHeight = Math.round(dimensions.height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const beatDuration = 60000 / (bpm * 4);
    let frameId = 0;
    /** What the last picture of a paused song shows; null while the next frame must be drawn. */
    let still: { time: number; segments: Record<number, SungSegment[]> | null } | null = null;

    const draw = () => {
      const now = performance.now();
      const audio = audioRef.current;
      const isPaused = audio?.paused || false;
      const segments = latestRef.current.sungSegmentsRef.current;
      const rawTime = audio?.currentTime ?? 0;
      // Compared instead of waiting for events: a phone's song clock moves without any
      if (isPaused && still?.time === rawTime && still.segments === segments) return;

      let currentTime = 0;
      if (audio) {
        const step = interpolateAudioTime(clockRef.current, rawTime, isPaused || audio.ended, now);
        clockRef.current = step.clock;
        currentTime = step.time;
      }
      // Master song beat; mic latency is compensated in the scoring engine, not here.
      const currentBeat = (currentTime * 1000 - gap) / beatDuration;
      const metrics: StageMetrics = {
        width: dimensions.width,
        height: dimensions.height,
        currentBeat,
        pixelsPerBeat: 40 * scale,
        playheadX: 150 * scale,
        centerPitch,
        noteHeight,
        scale,
      };

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, dimensions.width, dimensions.height);
      drawGrid(ctx, metrics, colors);
      drawNotes(ctx, metrics, colors, {
        notes,
        segments: segments || {},
        trackIndex,
        particles: particlesRef.current,
        newSparks: !isPaused,
      });
      particlesRef.current = drawParticles(ctx, particlesRef.current);

      const livePitch = latestRef.current.currentPitchRef.current?.note ?? -1;
      if (!isPaused && livePitch > 0) {
        lastValidPitchRef.current = livePitch;
        lastValidTimeRef.current = now;
      }
      const shown = resolveDisplayedPitch(
        livePitch,
        lastValidPitchRef.current,
        now - lastValidTimeRef.current,
        isPaused,
      );
      if (shown.pitch !== null && shown.alpha > 0.01) {
        const target = octaveTargetPitch(notes, currentBeat, centerPitch);
        octaveShiftRef.current = nextOctaveShift(shown.pitch, target, octaveShiftRef.current);
        drawCursor(
          ctx,
          metrics,
          colors,
          shown.pitch + octaveShiftRef.current,
          shown.alpha,
          showNoteLabels,
        );
      }

      drawOverlays(
        ctx,
        colors,
        { enabled: showDebugOverlay, beat: currentBeat, centerPitch, tv: scale > 1 },
        label,
      );
      // The last sparks still fly in a pause
      still = isPaused && !particlesRef.current.length ? { time: rawTime, segments } : null;
    };

    const frame = () => {
      try {
        draw();
      } catch (e) {
        console.error('Error in PitchVisualizer animate loop:', e);
      }
      frameId = requestAnimationFrame(frame);
    };

    const stopWatching = onPictureLost(canvas, () => {
      still = null;
    });
    frameId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(frameId);
      stopWatching();
    };
  }, [
    canvasRef,
    audioRef,
    bpm,
    gap,
    notes,
    dimensions,
    centerPitch,
    noteHeight,
    scale,
    trackIndex,
    colors,
    showNoteLabels,
    showDebugOverlay,
    label,
    hidden,
  ]);
}
