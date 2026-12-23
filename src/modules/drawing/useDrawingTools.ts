import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import {
  INITIAL_TOOL_STATE,
  createOneShotTracker,
  readToolState,
  sameToolState,
  type DrawingToolState,
  type DrawingToolType,
} from './drawingTools';
import type { ExcalidrawScenePayload } from './excalidrawScene';

/** The part of Excalidraw's imperative API the canvas uses. */
export interface DrawingCanvasApi {
  updateScene: (
    scene: Partial<ExcalidrawScenePayload> | { appState: Record<string, unknown> },
  ) => void;
  setActiveTool: (tool: { type: DrawingToolType; insertOnCanvasDirectly?: boolean }) => void;
  toggleSidebar: (sidebar: { name: string; tab?: string; force?: boolean }) => boolean;
}

export interface DrawingToolActions {
  setTool: (tool: DrawingToolType) => void;
  setColor: (color: string) => void;
  setStrokeWidth: (width: number) => void;
  setLocked: (locked: boolean) => void;
  setPenMode: (penMode: boolean) => void;
  openLibrary: () => void;
  undo: () => void;
  redo: () => void;
}

/** Follows Excalidraw's active tool, returns to the pencil after a one-shot tool, and sets tools. */
export function useDrawingTools(
  api: DrawingCanvasApi | null,
  containerRef: RefObject<HTMLElement | null>,
) {
  const [state, setState] = useState<DrawingToolState>(INITIAL_TOOL_STATE);
  const stateRef = useRef(state);
  const [tracker] = useState(createOneShotTracker);

  const onAppStateChange = useCallback(
    (appState: Record<string, unknown> | null) => {
      if (!appState) return;
      const next = readToolState(appState);
      if (!sameToolState(stateRef.current, next)) {
        stateRef.current = next;
        setState(next);
      }
      if (tracker.change(appState)) api?.setActiveTool({ type: 'freedraw' });
    },
    [api, tracker],
  );

  const onPointerDownCapture = useCallback(
    (event: { target: EventTarget }) => {
      if (event.target instanceof HTMLCanvasElement) tracker.press();
    },
    [tracker],
  );

  const actions = useMemo<DrawingToolActions>(() => {
    const setAppState = (appState: Record<string, unknown>) => api?.updateScene({ appState });
    // the imperative API has no undo; Excalidraw's own button is in the DOM, also while hidden
    const press = (testId: string) =>
      containerRef.current?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.click();
    /** Colour and width are for drawing: leave the eraser, the arrow and the hand. */
    const drawAgain = () => {
      if (['eraser', 'selection', 'hand'].includes(stateRef.current.tool)) {
        api?.setActiveTool({ type: 'freedraw' });
      }
    };
    return {
      setTool: (type) =>
        api?.setActiveTool(type === 'image' ? { type, insertOnCanvasDirectly: true } : { type }),
      setColor: (color) => {
        setAppState({ currentItemStrokeColor: color });
        drawAgain();
      },
      setStrokeWidth: (width) => {
        setAppState({ currentItemStrokeWidth: width });
        drawAgain();
      },
      setLocked: (locked) =>
        setAppState({
          activeTool: {
            type: stateRef.current.tool,
            customType: null,
            lastActiveTool: null,
            locked,
          },
        }),
      setPenMode: (penMode) => setAppState({ penMode }),
      openLibrary: () => api?.toggleSidebar({ name: 'default', tab: 'library', force: true }),
      undo: () => press('button-undo'),
      redo: () => press('button-redo'),
    };
  }, [api, containerRef]);

  return { state, actions, onAppStateChange, onPointerDownCapture };
}
