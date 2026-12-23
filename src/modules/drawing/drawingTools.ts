/** What the drawing canvas knows about Excalidraw's tools: pure, no React, no Excalidraw import. */
import type { ExcalidrawScenePayload } from './excalidrawScene';

/** Tools that Excalidraw drops for the selection arrow after one use, unless "keep" is on. */
const ONE_SHOT_TOOLS = [
  'line',
  'arrow',
  'rectangle',
  'diamond',
  'ellipse',
  'text',
  'image',
  'frame',
  'magicframe',
  'embeddable',
];

export type DrawingToolType =
  | 'freedraw'
  | 'eraser'
  | 'selection'
  | 'hand'
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'text'
  | 'image';

export interface DrawingToolState {
  tool: string;
  /** A shape tool stays active after use. */
  locked: boolean;
  strokeColor: string;
  strokeWidth: number;
  /** A stylus was used: Excalidraw then ignores fingers while `penMode` is on. */
  penDetected: boolean;
  penMode: boolean;
}

interface DrawingColor {
  /** Key below `drawing.colors`. */
  name: string;
  value: string;
}

/** Always visible on a phone. Values are Excalidraw's own palette, so both pickers agree. */
export const QUICK_COLORS: readonly DrawingColor[] = [
  { name: 'black', value: '#1e1e1e' },
  { name: 'red', value: '#e03131' },
  { name: 'yellow', value: '#ffd43b' },
  { name: 'green', value: '#2f9e44' },
  { name: 'blue', value: '#1971c2' },
  { name: 'brown', value: '#846358' },
];

export const MORE_COLORS: readonly DrawingColor[] = [
  { name: 'orange', value: '#f08c00' },
  { name: 'pink', value: '#f783ac' },
  { name: 'purple', value: '#9c36b5' },
  { name: 'lightBlue', value: '#4dabf7' },
  { name: 'lightGreen', value: '#69db7c' },
  { name: 'beige', value: '#eaddd7' },
  { name: 'gray', value: '#868e96' },
  { name: 'white', value: '#ffffff' },
];

export const STROKE_WIDTHS = [
  { name: 'thin', value: 1 },
  { name: 'medium', value: 2 },
  { name: 'thick', value: 4 },
] as const;

export const INITIAL_TOOL_STATE: DrawingToolState = {
  tool: 'freedraw',
  locked: false,
  strokeColor: QUICK_COLORS[0].value,
  strokeWidth: 2,
  penDetected: false,
  penMode: false,
};

/** The scene as handed to Excalidraw: whatever tool it was saved with, it opens with the pencil. */
export const withPencil = (scene: ExcalidrawScenePayload): ExcalidrawScenePayload => ({
  ...scene,
  appState: {
    ...scene.appState,
    activeTool: { type: 'freedraw', customType: null, locked: false, lastActiveTool: null },
  },
});

type AppState = Record<string, unknown>;

export const readToolState = (appState: AppState): DrawingToolState => {
  const active = (appState.activeTool ?? {}) as { type?: string; locked?: boolean };
  return {
    tool: active.type ?? INITIAL_TOOL_STATE.tool,
    locked: Boolean(active.locked),
    strokeColor: String(appState.currentItemStrokeColor ?? INITIAL_TOOL_STATE.strokeColor),
    strokeWidth: Number(appState.currentItemStrokeWidth ?? INITIAL_TOOL_STATE.strokeWidth),
    penDetected: Boolean(appState.penDetected),
    penMode: Boolean(appState.penMode),
  };
};

export const sameToolState = (a: DrawingToolState, b: DrawingToolState): boolean =>
  (Object.keys(a) as (keyof DrawingToolState)[]).every((key) => a[key] === b[key]);

/** A shape is still being drawn or a text typed; the tool must not change yet. */
const isBusy = (appState: AppState): boolean =>
  appState.cursorButton === 'down' ||
  [appState.newElement, appState.multiElement, appState.editingTextElement].some(Boolean);

/**
 * Tells when a one-shot tool was used up, so the canvas can go back to the pencil. Choosing the
 * selection arrow by hand is left alone: then no one-shot tool touched the canvas before, or
 * "keep" was on, with which Excalidraw never changes the tool by itself.
 */
export const createOneShotTracker = () => {
  let current: string = INITIAL_TOOL_STATE.tool;
  let kept = false;
  let used = false;
  return {
    /** A press on the canvas, before Excalidraw reacts to it. */
    press: () => {
      used ||= !kept && ONE_SHOT_TOOLS.includes(current);
    },
    /** Every state change of Excalidraw; true once when the pencil should come back. */
    change: (appState: AppState): boolean => {
      const { tool, locked } = readToolState(appState);
      // switching "keep" off in Excalidraw's toolbar also drops the tool for the arrow
      const dropped = kept && !locked && current !== 'selection';
      kept = locked;
      if (tool !== 'selection') {
        // an image is placed from the file dialog, without a press on the canvas
        if (tool !== current) used = tool === 'image';
        current = tool;
        return false;
      }
      current = tool;
      used ||= dropped;
      if (!used || isBusy(appState)) return false;
      used = false;
      return true;
    },
  };
};
