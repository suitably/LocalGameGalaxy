/**
 * The one role-permission rule set of Melodiq, used by the host (request handlers) and by the
 * phone UI (what to show). Roles are `ClientRole` values, but callers hold them as plain strings
 * (stored, received over the wire) or `undefined`, so `can` takes both.
 */

/** What a role may be asked about. */
export type RoleAction =
  /** Add a song to the queue or select one (`queue.add`, `queue.select_song`). */
  | 'request_song'
  /** Reorder / clear the queue, remove any entry. */
  | 'manage_queue'
  /** Start a requested song at once instead of queueing it. */
  | 'force_play'
  /** Download songs from the companion server's catalogue. */
  | 'download'
  /** Playback commands of a phone (`play`, `pause`, `next`, ...). */
  | 'control_playback'
  /** End the session from a phone (`exit`). */
  | 'end_session'
  /** Read and change the host's settings remotely. */
  | 'edit_host_settings'
  /** Server-side song tools in the song action menu (vocal separation, sync, delete, ...). */
  | 'manage_songs';

type Role = string | undefined;

const isQueueManager = (role: Role) => role === 'admin' || role === 'queue_manager';

/** Whether `role` may do `action`; `undefined` and unknown roles are not guests. */
export function can(role: Role, action: RoleAction): boolean {
  switch (action) {
    case 'request_song':
      return role !== 'guest';
    case 'manage_queue':
    case 'force_play':
    case 'download':
    case 'control_playback':
      return isQueueManager(role);
    case 'end_session':
    case 'edit_host_settings':
    case 'manage_songs':
      return role === 'admin';
  }
}
