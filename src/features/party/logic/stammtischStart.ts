/**
 * Where this app session started [ID: LOGIC-PARTY-STAMMTISCH-START]
 *
 * "Open on start" (`takeAutoOpenStammtisch`) belongs to a start on the hub. A session that starts
 * elsewhere (invite link, game address) uses its one answer up here, so reaching the hub later
 * does not jump into the Stammtisch (#1582). Apart from `stammtisch.ts`, because the app shell
 * calls it and must not load the party modules.
 */
import { sessionStorageSafe, STORAGE_KEYS } from '../../../lib/storage';

export function noteAppStart(onHub: boolean): void {
  if (!onHub) sessionStorageSafe.set(STORAGE_KEYS.STAMMTISCH_AUTO_OPENED, '1');
}
