import type { SungSegment } from '../gameplay/PitchVisualizer';
import type { YouTubeConsent } from '../../../modules/youtube';
import type { PassiveGameState, PassivePlayerState } from '../types';

/**
 * Host game state streams to the TV and the phones [ID: LOGIC-MELODIQ-TV-STREAM]
 *
 * `buildHostState` is the one place that assembles the host's game state from a playback report
 * (`hostStopState` when no song runs); add a new field there. `hooks/useHostStateStream.ts` sends
 * it to the TV (~30/s) and the phones (~20/s), each through a `createStateStream`. Two things
 * keep that cheap:
 * - `createSegmentDeltaEncoder`: a player's sung segments grow over the whole song; sending them
 *   in full every time made each message bigger and the TV slower towards the end. Only notes
 *   whose segments changed are sent, plus a full keyframe every `TV_KEYFRAME_MS` (a TV or phone
 *   that connects or reloads mid-song is complete again within that time).
 * - `shouldRenderTvState`: the TV re-renders the session only when something visible in React
 *   changes; the fast data (clock, pitch, scores, segments) reaches `usePassiveSync` through the
 *   window event and refs.
 */

export const TV_KEYFRAME_MS = 2000;
/** The TV re-renders at least this often, so slow-moving values (e.g. resume time) stay fresh. */
export const TV_RENDER_REFRESH_MS = 1000;

type Segments = Record<number, SungSegment[]>;

const signature = (list: SungSegment[]): string => {
  const last = list[list.length - 1];
  return last ? `${list.length}:${last.startBeat}:${last.endBeat}` : '0';
};

export interface SegmentDeltaEncoder {
  /** Returns a copy of `state` whose players carry only changed segments (or all, on a keyframe). */
  encode<T extends Partial<PassiveGameState>>(state: T, now: number): T;
}

export function createSegmentDeltaEncoder(keyframeMs = TV_KEYFRAME_MS): SegmentDeltaEncoder {
  // player id → note index → signature of what the TV has
  let sent = new Map<string, Map<string, string>>();
  let lastKeyframe = -Infinity;

  const encodePlayer = (player: PassivePlayerState, keyframe: boolean): PassivePlayerState => {
    const segments = player.sungSegments;
    if (!segments) return player;
    const entries = Object.entries(segments);
    let known = sent.get(player.id);
    // Fewer notes than the TV knows: a new song or a reset; send this player in full
    const full = keyframe || !known || entries.length < known.size;
    if (full || !known) {
      known = new Map();
      sent.set(player.id, known);
    }
    const changed: Segments = {};
    for (const [note, list] of entries) {
      const sig = signature(list);
      if (full || known.get(note) !== sig) {
        known.set(note, sig);
        changed[Number(note)] = list;
      }
    }
    return { ...player, sungSegments: changed, sungSegmentsDelta: !full };
  };

  return {
    encode(state, now) {
      if (!state.players || state.players.length === 0) return state;
      const keyframe = now - lastKeyframe >= keyframeMs;
      if (keyframe) {
        lastKeyframe = now;
        sent = new Map();
      }
      return { ...state, players: state.players.map((p) => encodePlayer(p, keyframe)) };
    },
  };
}

/** Shortest time between two game states to the TV (~30/s; it interpolates the host clock). */
export const TV_STATE_INTERVAL_MS = 33;
/** Shortest time between two game states to the phones (~20/s). */
export const PHONE_STATE_INTERVAL_MS = 50;

export interface StateStream {
  /**
   * The state to send now, or null when throttled away; `build` runs only when one is sent, and
   * a play/stop change (or a `force`d state, e.g. the stop state) is never dropped. Sung
   * segments are encoded as deltas.
   */
  next<T extends Partial<PassiveGameState>>(
    isPlaying: boolean | undefined,
    now: number,
    build: () => T,
    force?: boolean,
  ): T | null;
}

/** One throttled, delta-encoded output of the host's game state (TV or phones). */
export function createStateStream(intervalMs: number): StateStream {
  const encoder = createSegmentDeltaEncoder();
  let lastSent = -Infinity;
  let lastPlaying: boolean | undefined;
  return {
    next(isPlaying, now, build, force = false) {
      if (!force && isPlaying === lastPlaying && now - lastSent < intervalMs) return null;
      lastPlaying = isPlaying;
      lastSent = now;
      return encoder.encode(build(), now);
    },
  };
}

/** The song a host state names (`activeSong`), for the phones' and the TV's "now playing". */
export interface HostStateSong {
  id: string;
  title: string;
  artist: string;
}

/** The host session's results screens, which the TV and the phones show too. */
export interface HostSessionFlags {
  /** The song is over (scoreboard). */
  isFinished?: boolean;
  /** "Next" during a song paused it for the scoreboard. */
  isPausedForScore?: boolean;
}

/**
 * One playback report of the host's scoring loop (every frame). `getPlayers` builds the player
 * list only when a stream actually sends.
 */
export type HostStateUpdate = Partial<PassiveGameState> & {
  getPlayers?: () => PassiveGameState['players'];
  duration?: number;
  progress?: number;
  activeSong?: { id: string; title?: string; artist?: string } | null;
};

/** What goes on the wire: `GAME_STATE` to the TV, `game_state_update` `{state}` to the phones. */
export type HostGameState = PassiveGameState & Omit<HostStateUpdate, 'getPlayers'>;

/**
 * Assembles the host game state from a playback report [ID: LOGIC-MELODIQ-HOST-STATE]. The one
 * place to add a field. `flags` is the host session's (null before it mounted: both false) or
 * undefined on a phone in client mode, which has no results screens to share (no flags sent).
 */
export function buildHostState(
  report: HostStateUpdate,
  song: HostStateSong,
  flags: HostSessionFlags | null | undefined,
  youTubeConsent: YouTubeConsent,
): HostStateUpdate {
  return {
    ...report,
    ...(flags !== undefined
      ? {
          isFinished: Boolean(flags?.isFinished),
          isPausedForScore: Boolean(flags?.isPausedForScore),
        }
      : {}),
    activeSongId: song.id,
    activeSong: { id: song.id, title: song.title, artist: song.artist },
    youTubeConsent,
  };
}

/** The state the host sends when no song runs (deselected, ended, or the player unmounted). */
export function hostStopState(): HostStateUpdate {
  return { isPlaying: false, currentTime: 0, activeSongId: null, players: [] };
}

/** The full state of a report: `getPlayers` runs here, so only when a stream sends. */
export function materializeHostState(update: HostStateUpdate): HostGameState {
  const { getPlayers, ...rest } = update;
  return { ...rest, players: rest.players ?? getPlayers?.() ?? [] } as HostGameState;
}

/**
 * The TV's segments after a report: merged for a delta, replaced otherwise. A new object when they
 * changed and the same one when not: a paused pitch lane draws by that.
 */
export function applySungSegments(
  current: Segments | null | undefined,
  incoming: Segments,
  isDelta: boolean | undefined,
): Segments {
  if (!isDelta || !current) return incoming;
  return Object.keys(incoming).length ? { ...current, ...incoming } : current;
}

type RenderKeys = Pick<
  PassiveGameState,
  'isPlaying' | 'isFinished' | 'isPausedForScore' | 'activeSongId' | 'youTubeConsent'
>;
const RENDER_KEYS: (keyof RenderKeys)[] = [
  'isPlaying',
  'isFinished',
  'isPausedForScore',
  'activeSongId',
  'youTubeConsent',
];

const playerIds = (state: Partial<PassiveGameState>) =>
  (state.players ?? []).map((p) => p.id).join(',');

/**
 * Whether the TV must hand `next` to React (re-render): on the first state, when a value React
 * shows changes, when the singers change, or after `TV_RENDER_REFRESH_MS` without a render.
 */
export function shouldRenderTvState(
  previous: Partial<PassiveGameState> | null,
  next: Partial<PassiveGameState>,
  msSinceRender: number,
): boolean {
  if (!previous) return true;
  if (msSinceRender >= TV_RENDER_REFRESH_MS) return true;
  if (RENDER_KEYS.some((key) => previous[key] !== next[key])) return true;
  return playerIds(previous) !== playerIds(next);
}

/** What one received host state changed, compared with the states before it. */
interface HostStateReceipt {
  /** React must take this state (`shouldRenderTvState`). */
  render: boolean;
  playingChanged: boolean;
  isPlaying: boolean;
  songChanged: boolean;
  activeSongId: string | null;
}

interface HostStateReceiver {
  receive(state: Partial<PassiveGameState>, now: number): HostStateReceipt;
  /** Forgets every state: the next one renders and is compared with "no song, not playing". */
  reset(): void;
}

/**
 * The receiving side of the host state stream [ID: LOGIC-MELODIQ-HOST-STATE-RECEIVER], one per
 * TV or phone. Only a rendered state is kept for the next comparison; that loses no change,
 * because a play or song change always renders.
 */
export function createHostStateReceiver(): HostStateReceiver {
  let last: Partial<PassiveGameState> | null = null;
  let renderedAt = 0;
  return {
    receive(state, now) {
      const isPlaying = Boolean(state.isPlaying);
      const activeSongId = state.activeSongId || null;
      const receipt: HostStateReceipt = {
        render: shouldRenderTvState(last, state, now - renderedAt),
        playingChanged: isPlaying !== Boolean(last?.isPlaying),
        isPlaying,
        songChanged: activeSongId !== (last?.activeSongId || null),
        activeSongId,
      };
      if (receipt.render) {
        last = state;
        renderedAt = now;
      }
      return receipt;
    },
    reset() {
      last = null;
      renderedAt = 0;
    },
  };
}
