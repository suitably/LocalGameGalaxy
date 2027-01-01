import React, { useRef, useMemo } from 'react';
import { Box, useTheme } from '@mui/material';
import type { SongWithNotes } from '../logic/songVocals';
import type { PitchResult } from '../audio/MicrophoneManager';
import { VisualizerBoundary } from './pitch/VisualizerBoundary';
import { computePitchLayout } from './logic/pitchLayout';
import { resolvePitchColors } from './pitch/pitchColors';
import { useContainerSize } from './pitch/useContainerSize';
import { usePitchCanvas } from './pitch/usePitchCanvas';

export type { SongWithNotes } from '../logic/songVocals';

/**
 * Represents a historical segment of successfully sung notes by a user.
 * Used to draw the filled progress inside target note rectangles.
 */
export interface SungSegment {
  /** Index of the note in the track's notes list. */
  noteIndex: number;
  /** The start beat of the successful pitch match. */
  startBeat: number;
  /** The end beat of the successful pitch match. */
  endBeat: number;
  /** The index of the track this segment was sung on. */
  trackIndex?: number;
}

interface PitchVisualizerProps {
  /** The song metadata containing the note tracks. */
  song: SongWithNotes;
  /** Ref to the audio element acting as the master timing clock. */
  audioRef: React.RefObject<HTMLAudioElement | null>;
  /** Optional custom canvas height (falls back to container auto-resize). */
  height?: number;
  /** React Ref containing the player's latest real-time pitch result. */
  currentPitchRef: React.RefObject<PitchResult | null>;
  /** React Ref recording all matching segments sung by the player. */
  sungSegmentsRef: React.MutableRefObject<Record<number, SungSegment[]>>;
  /** Show debugging info (current beat, center pitch). */
  showDebugOverlay?: boolean;
  /** Label to overlay on the top left (e.g., player name). */
  label?: string;
  /** Profile hue (0-360); drawn as the nearest piece colour (DESIGN.md §2.3). */
  hue?: number;
  /** Toggle displaying note name labels (e.g., C4, D#5). */
  showNoteLabels?: boolean;
  /** Calibrated microphone input latency offset in milliseconds. */
  latency?: number;
  /** Which duet/instrument track index to visualize. */
  trackIndex?: number;
  /** Horizontal zoom multiplier scale. */
  scale?: number;
  /** Mounted but not visible (session behind the library): nothing is drawn. */
  hidden?: boolean;
}

const PitchVisualizerContent = React.memo<PitchVisualizerProps>(
  ({
    song,
    audioRef,
    height,
    currentPitchRef,
    sungSegmentsRef,
    showDebugOverlay = false,
    label,
    hue = 190,
    showNoteLabels = true,
    trackIndex = 0,
    scale = 1.0,
    hidden = false,
  }) => {
    const theme = useTheme();
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const dimensions = useContainerSize(containerRef, height);
    const colors = useMemo(() => resolvePitchColors(theme, hue), [theme, hue]);
    const notes = useMemo(
      () =>
        (song.tracks && song.tracks[trackIndex] ? song.tracks[trackIndex].notes : song.notes) || [],
      [song.tracks, song.notes, trackIndex],
    );
    const { centerPitch, noteHeight } = useMemo(
      () => computePitchLayout(notes, dimensions.height, scale),
      [notes, dimensions.height, scale],
    );

    usePitchCanvas({
      canvasRef,
      audioRef,
      currentPitchRef,
      sungSegmentsRef,
      bpm: song.bpm || 120,
      gap: song.gap || 0,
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
    });

    return (
      <Box
        ref={containerRef}
        sx={{
          position: 'absolute',
          inset: 0,
          bgcolor: 'transparent',
          overflow: 'hidden',
        }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      </Box>
    );
  },
);

export const PitchVisualizer = (props: PitchVisualizerProps) => (
  <VisualizerBoundary>
    <PitchVisualizerContent {...props} />
  </VisualizerBoundary>
);
