/**
 * Direct calls between hooks that used to travel as window events (`melodiq_play_playlist_trigger`,
 * `melodiq_remote_select_song`, `melodiq_host_command`, `melodiq_direct_volume`,
 * `melodiq_tv_playback_command`, `melodiq_client_session_sync`, and the TV session's song end).
 * The listener registers a handler while it is mounted; callers invoke every registered handler.
 */
import { createLogger } from '../../../lib/logger';
import type { SongMeta } from '../db';
import type { MelodiqParticipant } from '../types';
import type { RemoteSongSelection } from './queueRoom';
import type { RemoteCommandName } from './remoteCommands';

const log = createLogger('PlaybackActions');

interface HostCommand {
  command: RemoteCommandName;
  value: unknown;
}

/** Volume overrides (0..1) applied by the player while a slider is dragged, before the settings commit. */
interface DirectVolume {
  songVolume?: number;
  vocalsVolume?: number;
  masterVolume?: number;
}

/** The host's pause/resume for a passive TV session. */
type TvPlaybackCommand = 'PAUSE' | 'RESUME';

/** The song and singers the host plays, as a client's view follows them (`null` song: back to Home). */
interface ClientSessionSync {
  activeSong?: { id: string; title?: string; artist?: string } | null;
  participants?: MelodiqParticipant[];
}

export interface HandlerRegistryOptions {
  /** Warn (dev) when a call finds no handler; set `false` where an empty registry is normal. Default `true`. */
  warnWhenEmpty?: boolean;
}

export interface HandlerRegistry<Args> {
  /** Adds a handler; the returned function removes it again. */
  register: (handler: (args: Args) => void) => () => void;
  /** Runs all handlers synchronously; one throwing handler is logged and does not stop the others. */
  call: (args: Args) => void;
}

export function createHandlerRegistry<Args>(
  name: string,
  { warnWhenEmpty = true }: HandlerRegistryOptions = {},
): HandlerRegistry<Args> {
  const handlers = new Set<(args: Args) => void>();
  return {
    register: (handler) => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
    call: (args) => {
      if (handlers.size === 0) {
        if (warnWhenEmpty && import.meta.env.DEV)
          log.warn(`${name}: no handler registered, call ignored`);
        return;
      }
      [...handlers].forEach((handler) => {
        try {
          handler(args);
        } catch (err) {
          log.error(`${name}: handler failed`, err);
        }
      });
    },
  };
}

const playPlaylist = createHandlerRegistry<SongMeta>('playPlaylistSong');
const remoteSelectSong = createHandlerRegistry<RemoteSongSelection>('remoteSelectSong');
const hostCommand = createHandlerRegistry<HostCommand>('hostCommand');
// Empty registries are normal for these: no player / TV session / client view is mounted.
const quiet = { warnWhenEmpty: false };
const directVolume = createHandlerRegistry<DirectVolume>('directVolume', quiet);
const tvPlaybackCommand = createHandlerRegistry<TvPlaybackCommand>('tvPlaybackCommand', quiet);
const tvSongEnded = createHandlerRegistry<void>('tvSongEnded', quiet);
const clientSessionSync = createHandlerRegistry<ClientSessionSync>('clientSessionSync', quiet);

/** Plays the first song of a playlist that `playPlaylistNow` just queued. */
export const registerPlayPlaylistSong = playPlaylist.register;
export const callPlayPlaylistSong = playPlaylist.call;
/** A phone's `queue.select_song` request, run by the host's playback. */
export const registerRemoteSelectSong = remoteSelectSong.register;
export const callRemoteSelectSong = remoteSelectSong.call;
/** A phone's playback command (`play`, `pause`, `toggle`, `next`, ...). */
export const registerHostCommand = hostCommand.register;
export const callHostCommand = hostCommand.call;
/** A slider drag's volume, applied by the running player without a settings round trip. */
export const registerDirectVolume = directVolume.register;
export const callDirectVolume = directVolume.call;
/** The TV receiver's `PAUSE` / `RESUME` for the passive TV session. */
export const registerTvPlaybackCommand = tvPlaybackCommand.register;
export const callTvPlaybackCommand = tvPlaybackCommand.call;
/** The TV session's song end, sent by the TV receiver to the host. */
export const registerTvSongEnded = tvSongEnded.register;
export const callTvSongEnded = () => tvSongEnded.call();
/** The host's current song and singers, for a client's session view. */
export const registerClientSessionSync = clientSessionSync.register;
export const callClientSessionSync = clientSessionSync.call;
