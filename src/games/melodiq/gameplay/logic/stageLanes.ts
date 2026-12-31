import type { PlayerRuntime } from '../hooks/PlayerRuntime';

/**
 * Whose pitch lanes a screen shows [ID: LOGIC-MELODIQ-STAGE-LANES]
 *
 * A shared screen (TV, laptop, tablet) shows every singer. A phone is one singer's own screen:
 * a phone client shows the lane of its own singer, and a phone that hosts shows the singers on
 * its own microphone as long as no TV is connected. With a TV the hosting phone is the
 * controller of the shared screen and keeps every lane.
 */
export type LaneScope =
  | { kind: 'all' }
  /** Singers using this device's microphone (hosting phone). */
  | { kind: 'local' }
  /** The singer of one phone client. */
  | { kind: 'device'; deviceId: string };

export interface LaneScopeInput {
  isClient: boolean;
  clientDeviceId?: string;
  /** This device is a phone (see `isPhoneScreen`). */
  isPhone: boolean;
  /** A TV shows the stage (the host only mirrors and controls it). */
  hasTv: boolean;
  /** TV view or another passive mirror: always everything the host sends. */
  isMirror: boolean;
}

export function laneScope({
  isClient,
  clientDeviceId,
  isPhone,
  hasTv,
  isMirror,
}: LaneScopeInput): LaneScope {
  if (isClient)
    return clientDeviceId ? { kind: 'device', deviceId: clientDeviceId } : { kind: 'all' };
  if (isMirror || hasTv || !isPhone) return { kind: 'all' };
  return { kind: 'local' };
}

interface LanePlayer {
  config: { id: string; deviceId?: string; isRemote?: boolean };
}

/** Players whose lane belongs on this screen. */
export function playersInScope<P extends LanePlayer>(players: P[], scope: LaneScope): P[] {
  if (scope.kind === 'all') return players;
  if (scope.kind === 'local') return players.filter((p) => !p.config.isRemote);
  return players.filter(
    (p) => p.config.deviceId === scope.deviceId || p.config.id === scope.deviceId,
  );
}

/** Shorter screen side up to which a touch device counts as a phone (tablets are shared screens). */
const PHONE_MAX_SHORT_SIDE = 600;

/** A touch-first device with a phone-sized screen, in either orientation. */
export const isPhoneScreen = (coarsePointer: boolean, width: number, height: number): boolean =>
  coarsePointer && Math.min(width, height) > 0 && Math.min(width, height) <= PHONE_MAX_SHORT_SIDE;

export function filterVisiblePlayers(
  players: PlayerRuntime[],
  activeParticipantKeys: Set<string>,
  scope: LaneScope = { kind: 'all' },
  customLayouts?: Record<number, string>,
): PlayerRuntime[] {
  const candidates = players.filter((p) => {
    if (p.config.isRemote && !(p.mic || p.webRtcManager)) return false;
    if (p.config.hidePitch) return false;

    if (activeParticipantKeys.size > 0) {
      const devId = p.config.deviceId;
      const profId = p.config.id;
      const peerId = p.remotePeerId;
      const isInActiveSession =
        (profId && activeParticipantKeys.has(profId)) ||
        (devId && activeParticipantKeys.has(devId)) ||
        (peerId && activeParticipantKeys.has(peerId));
      if (!isInActiveSession) return false;
    }

    return true;
  });

  // A phone shows its own singer(s) only; shared screens show everyone (stageLanes.ts)
  const list = playersInScope(candidates, scope);

  const numPlayers = list.length;
  const layoutRule = customLayouts ? customLayouts[numPlayers] : '';
  if (layoutRule === '0') {
    return [];
  }
  return list;
}

/**
 * Whether the stage understands a lane rule: singers per row, separated by dots or dashes
 * ("1.2" = one above, two below), "0" (no lanes) or "auto". Others fall back to automatic.
 */
export const isLaneRule = (rule: string): boolean =>
  rule === 'auto' || rule === '0' || /^[1-9]\d*([.-][1-9]\d*)*$/.test(rule);

/** Singers per row of a rule; empty when it names no usable number. */
const laneRows = (rule: string): number[] =>
  rule
    .split(/[.-]/)
    .map(Number)
    .filter((n) => !isNaN(n) && n > 0);

const placesIn = (rows: number[]): number => rows.reduce((sum, n) => sum + n, 0);

export type LaneRuleProblem = { kind: 'malformed' } | { kind: 'tooFew'; places: number };

/** Why the stage cannot use a rule for this many singers; more places than singers are fine. */
export function laneRuleProblem(rule: string, numPlayers: number): LaneRuleProblem | null {
  if (!isLaneRule(rule)) return { kind: 'malformed' };
  if (rule === 'auto' || rule === '0') return null;
  const places = placesIn(laneRows(rule));
  return places < numPlayers ? { kind: 'tooFew', places } : null;
}

export function computeGridLayout(
  numPlayers: number,
  customLayouts?: Record<number, string>,
  /** Portrait phone: the auto layout puts every lane in its own full-width row. */
  stacked = false,
): { rows: number[]; columnWidthPercent: number } {
  let layout = { rows: [1], columnWidthPercent: 100 };
  let layoutRule = customLayouts ? customLayouts[numPlayers] : '';

  if (layoutRule && layoutRule !== 'auto' && layoutRule !== '0') {
    const rows = laneRows(layoutRule);
    // With too few places a singer would have no lane: arrange them automatically instead.
    if (rows.length > 0 && placesIn(rows) >= numPlayers) {
      const maxCols = Math.max(...rows);
      return { rows, columnWidthPercent: 100 / maxCols };
    } else {
      layoutRule = '';
    }
  }

  if (!layoutRule || layoutRule === 'auto') {
    if (numPlayers > 0 && stacked) {
      layout = { rows: Array(numPlayers).fill(1), columnWidthPercent: 100 };
    } else if (numPlayers > 0) {
      const cols = Math.ceil(Math.sqrt(numPlayers));
      const numRows = Math.ceil(numPlayers / cols);
      const rows = Array(numRows).fill(cols);
      const remainder = numPlayers % cols;
      if (remainder !== 0) {
        rows[numRows - 1] = remainder;
      }
      layout = { rows, columnWidthPercent: 100 / cols };
    } else {
      layout = { rows: [], columnWidthPercent: 100 };
    }
  }

  return layout;
}
