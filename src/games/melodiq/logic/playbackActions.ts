/**
 * Direct calls between hooks of the host's React tree that used to travel as window events
 * (`melodiq_play_playlist_trigger`, `melodiq_remote_select_song`, `melodiq_host_command`).
 * The listener registers a handler while it is mounted; callers invoke every registered handler.
 */
import { createLogger } from '../../../lib/logger';
import type { SongMeta } from '../db';
import type { RemoteSongSelection } from './queueRoom';
import type { RemoteCommandName } from './remoteCommands';

const log = createLogger('PlaybackActions');

interface HostCommand {
  command: RemoteCommandName;
  value: unknown;
}

export interface HandlerRegistry<Args> {
  /** Adds a handler; the returned function removes it again. */
  register: (handler: (args: Args) => void) => () => void;
  /** Runs all handlers; warns (dev) and does nothing when none is registered. */
  call: (args: Args) => void;
}

export function createHandlerRegistry<Args>(name: string): HandlerRegistry<Args> {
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
        if (import.meta.env.DEV) log.warn(`${name}: no handler registered, call ignored`);
        return;
      }
      [...handlers].forEach((handler) => handler(args));
    },
  };
}

const playPlaylist = createHandlerRegistry<SongMeta>('playPlaylistSong');
const remoteSelectSong = createHandlerRegistry<RemoteSongSelection>('remoteSelectSong');
const hostCommand = createHandlerRegistry<HostCommand>('hostCommand');

/** Plays the first song of a playlist that `playPlaylistNow` just queued. */
export const registerPlayPlaylistSong = playPlaylist.register;
export const callPlayPlaylistSong = playPlaylist.call;
/** A phone's `queue.select_song` request, run by the host's playback. */
export const registerRemoteSelectSong = remoteSelectSong.register;
export const callRemoteSelectSong = remoteSelectSong.call;
/** A phone's playback command (`play`, `pause`, `toggle`, `next`, ...). */
export const registerHostCommand = hostCommand.register;
export const callHostCommand = hostCommand.call;
