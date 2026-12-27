import React, { useCallback, useState } from 'react';
import { LoadingState } from '../../components/common/LoadingState';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { DrawingCanvas, type DrawingCanvasProps } from './DrawingCanvas';
import {
  loadDrawingDraft,
  removeDrawingDraft,
  saveDrawingDraft,
  type DrawingDraftKey,
} from './drawingDrafts';

interface DraftedDrawingCanvasProps extends Omit<DrawingCanvasProps, 'onDraft'> {
  /** The turn this drawing is for. */
  draft: DrawingDraftKey;
}

const TurnCanvas: React.FC<DraftedDrawingCanvasProps> = ({ draft, ...canvas }) => {
  const [turn] = useState(draft); // a new turn mounts a new canvas
  const load = useCallback(() => loadDrawingDraft(turn), [turn]);
  const { data, loading } = useAsyncResource<string | null>(load, null);
  const keep = useCallback(
    (canvasData: string | null) =>
      void (canvasData === null ? removeDrawingDraft(turn) : saveDrawingDraft(turn, canvasData)),
    [turn],
  );
  if (loading) return <LoadingState fullHeight />;
  return (
    <DrawingCanvas
      {...canvas}
      initialCanvasData={data ?? canvas.initialCanvasData}
      onDraft={keep}
    />
  );
};

/** The drawing canvas of one turn: an unsent drawing is still there after leaving the screen (#2199). */
export const DraftedDrawingCanvas: React.FC<DraftedDrawingCanvasProps> = (props) => {
  const { gameId, turn, playerId } = props.draft;
  return <TurnCanvas key={JSON.stringify([gameId, turn, playerId])} {...props} />;
};
