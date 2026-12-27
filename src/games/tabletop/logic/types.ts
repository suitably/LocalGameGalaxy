/**
 * Tabletop Game Types & Domain Model [ID: GAME-TABLETOP-TYPES]
 */
import type { RoutineStep, RoutineTrigger } from './routineTypes';

export type {
  RoutineCmp,
  RoutineCondition,
  RoutineOperand,
  RoutinePoint,
  RoutineSeatRef,
  RoutineStep,
  RoutineTrigger,
} from './routineTypes';

import type { TabletopPlayMode } from '../../../lib/catalog/tableCatalog';

export type WidgetType =
  | 'card'
  | 'deck'
  | 'holder'
  | 'token'
  | 'die'
  | 'counter'
  | 'seat'
  | 'bag'
  | 'label'
  | 'timer'
  | 'spinner'
  | 'button';

/** A single renderable object within a card face template */
export interface FaceObject {
  type: 'image' | 'text';
  value: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  clipPath?: string;
  css?: string;
  borderRadius?: string;
  fontSize?: number;
  textAlign?: string;
  color?: string;
}

/** Grid snap definition for widget positioning */
export interface GridSnapDef {
  type?: string;
  x: number;
  y: number;
  offsetX?: number;
  offsetY?: number;
  alignX?: number;
  alignY?: number;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
}

/** Look of one alternative state (TTS `States`); switched with `NEXT_STATE`. */
export interface WidgetStateFace {
  label?: string;
  image?: string;
  color?: string;
  width?: number;
  height?: number;
  clipPath?: string;
  frontContent?: CardContent;
}

export interface BaseWidget {
  id: string;
  type: WidgetType;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  ownerSeat?: number; // 0-indexed player seat if private
  pinned?: boolean;
  /** Set on a copy blanked for a device outside its hidden zone (#551); never in the host's state. */
  redacted?: true;
  /** Moving it does not raise it (labels that must stay above or below pieces). */
  keepZOrder?: boolean;
  label?: string;
  /** i18n key for `label` (built-in games); applied on load by `localizeLabels`. */
  labelKey?: string;
  /** Values for `labelKey`; each is looked up under `games.tabletop.labels.<value>` first. */
  labelParams?: Record<string, string | number>;
  clipPath?: string;
  borderRadius?: string | number;
  customCss?: string;
  image?: string;
  parent?: string;
  supplyHolderId?: string;
  /** Alternative looks; index 0 is the imported state. */
  states?: WidgetStateFace[];
  stateIndex?: number;
  display?: boolean;
  movable?: boolean;
  grid?: GridSnapDef[];
  hasPileChild?: boolean;
  showAlways?: boolean;
  defaultWidth?: number;
  defaultHeight?: number;
}

export interface CardContent {
  type: 'text' | 'image';
  value: string;
  color?: string;
  /** TTS spritesheet metadata for CSS-based card rendering */
  spriteSheet?: {
    url: string;
    col: number;
    row: number;
    numWidth: number;
    numHeight: number;
  };
}

export interface CardWidget extends BaseWidget {
  type: 'card';
  deckId?: string;
  cardType?: string;
  frontContent: CardContent;
  backContent: CardContent;
  faceUp: boolean;
  rotation: number;
  inPile?: boolean;
  pileId?: string;
  isTransparent?: boolean;
  stackCount?: number;
  /** Multi-layer face objects from face template (when present, replaces frontContent for rendering) */
  faceObjects?: FaceObject[];
  /** Multi-layer back face objects from face template (for custom card backs) */
  backFaceObjects?: FaceObject[];
  /** VTT activeFace index (0 = back, 1+ = front faces) */
  activeFace?: number;
}

export interface DeckWidget extends BaseWidget {
  type: 'deck';
  cardIds: string[];
  backContent: CardContent;
  frontContent?: CardContent;
  isPile?: boolean;
  cardCount?: number;
  rotation?: number;
  faceUp?: boolean;
  activeFace?: number;
  faceObjects?: FaceObject[];
  backFaceObjects?: FaceObject[];
  /** Counts shuffles; a change plays the shuffle animation on every device. */
  shuffleCount?: number;
  /** Shuffle this deck whenever a fresh game starts (not when a session is resumed). */
  shuffleOnStart?: boolean;
}

export interface HolderWidget extends BaseWidget {
  type: 'holder';
  dropTargetTypes: WidgetType[];
  childIds: string[];
  layout: 'stack' | 'fan' | 'grid';
  isHand?: boolean; // True for player hands
  dropTarget?: boolean; // True if public discard/play target
  rotation?: number;
}

export interface TokenWidget extends BaseWidget {
  type: 'token';
  color?: string;
  shape?: 'circle' | 'square' | 'meeple' | 'rectangle';
  subText?: string;
  textColor?: string;
  rotation?: number;
  /**
   * How `image` fills the token: `fill` stretches it (a table image), `atlas-front` crops to the
   * front face of a chip/tile texture atlas (front square first, then back and edge). Default: by
   * shape.
   */
  imageFit?: 'fill' | 'atlas-front';
}

export interface CounterWidget extends BaseWidget {
  type: 'counter';
  value: number;
  step: number;
  min?: number;
  max?: number;
}

export interface DieWidget extends BaseWidget {
  type: 'die';
  currentValue: number;
  sides: number;
  /** Rolls so far: every device that shows the die plays the roll animation when it grows (#925). */
  rollCount?: number;
  color?: string;
  pipColor?: string;
}

export interface SeatWidget extends BaseWidget {
  type: 'seat';
  index: number; // 0-based like `ownerSeat`
  color: string;
  player?: string;
  hand?: string;
  turn?: boolean;
}

export interface BagWidget extends BaseWidget {
  type: 'bag';
  color?: string; // Fabric/pouch color (from TTS ColorDiffuse)
  isInfinite?: boolean; // Infinite supply if true
  itemCount?: number; // Count for finite bags
  itemIds?: string[]; // IDs for finite bags
  templateWidget?: TabletopWidget; // Template widget to clone when drawn from
  previewImage?: string; // Preview image of contained token/item
  previewLabel?: string; // Label of contained token/item
}

/** Free text on the table. */
export interface LabelWidget extends BaseWidget {
  type: 'label';
  text: string;
  fontSize?: number;
  color?: string;
}

/** Countdown (`durationMs` > 0) or stopwatch; time runs while `runningSince` is set. */
export interface TimerWidget extends BaseWidget {
  type: 'timer';
  durationMs: number;
  elapsedMs: number;
  runningSince?: number;
}

/** Wheel with options; `value` is the index of the last result. */
export interface SpinnerWidget extends BaseWidget {
  type: 'spinner';
  options: string[];
  value?: number;
  angle: number;
}

/** Clickable button that runs a fixed list of table actions (no code). */
export interface ButtonWidget extends BaseWidget {
  type: 'button';
  text: string;
  color?: string;
  routine: RoutineStep[];
  /** Events that run the routine without a click. */
  triggers?: RoutineTrigger[];
  /**
   * Imported TTS click function the Lua translator could not turn into a routine. While the
   * routine is empty the button is shown inert with a tooltip; authoring a routine revives it.
   */
  untranslated?: string;
}

export type TabletopWidget =
  | CardWidget
  | DeckWidget
  | HolderWidget
  | TokenWidget
  | CounterWidget
  | DieWidget
  | SeatWidget
  | BagWidget
  | LabelWidget
  | TimerWidget
  | SpinnerWidget
  | ButtonWidget;

export interface TabletopTableConfig {
  width: number;
  height: number;
  backgroundColor?: string;
  backgroundImageUrl?: string;
  gridSnap?: number;
}

interface TabletopGameMetadata {
  id: string;
  name: string;
  description?: string;
  author?: string;
  version?: string;
  minPlayers?: number;
  maxPlayers?: number;
  supportedModes?: TabletopPlayMode[];
}

export interface HiddenZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string; // Player seat color or fog color e.g. '#4caf50' or '#222222'
  ownerSeat?: number; // 0-indexed player seat index that owns the zone; undefined = GM/table
  revealed?: boolean; // When true, content is temporarily revealed to all players
  label?: string;
}

/** Invisible trigger area of an imported game (TTS `ScriptingTrigger`); only scripts use it. */
export interface ScriptZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

import type { ImportReport, GameScripts, RuleScriptRef } from './importTypes';
export type {
  ImportTypeCount,
  ImportReport,
  ScriptEntry,
  GameScripts,
  UntranslatedScriptFunction,
} from './importTypes';

/** Source format of a game; `tts-workshop` marks third-party Tabletop Simulator content (D4). */
export type TabletopGameFormat = 'flat-json' | 'pcio-folder' | 'tts-workshop' | 'unknown';

export interface TabletopGameDefinition extends TabletopGameMetadata, RuleScriptRef {
  version: string;
  /** Set by the TTS importer; such games are never exported as a share file (`shareRules.ts`). */
  format?: TabletopGameFormat;
  /** Companion copy of an imported third-party game: private to that server (D4). */
  companionPrivate?: boolean;
  minPlayers: number;
  maxPlayers: number;
  supportedModes: TabletopPlayMode[];
  table: TabletopTableConfig;
  widgets: Record<string, TabletopWidget>;
  assetFiles?: Record<string, string>; // Base64 or Blob URLs
  updatedAt?: number;
  ruleText?: string;
  hiddenZones?: Record<string, HiddenZone>;
  // `handRequests` (#557) is added in `handRequests.ts` (interface merging; line budget).
  scriptZones?: Record<string, ScriptZone>;
  importReport?: ImportReport;
  scripts?: GameScripts;
}

export interface TabletopGameSummary extends TabletopGameMetadata {
  version: string;
  minPlayers: number;
  maxPlayers: number;
  supportedModes: TabletopPlayMode[];
  cardCount: number;
  widgetCount: number;
  updatedAt: number;
  format?: TabletopGameFormat;
  /** Listed by the companion server and saved from the app there, so it can be changed. */
  serverSaved?: boolean;
}

export const HEX_CLIP_PATH = 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)';
export const CIRCLE_CLIP_PATH = 'circle(50% at 50% 50%)';
