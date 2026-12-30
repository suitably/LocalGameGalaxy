/**
 * Whether this app hosts songs itself [ID: LIB-DEVICE-SONGS-HOST]
 *
 * The app comes first; a companion server that was entered and is on takes over searches and
 * downloads. Songs already on the device stay listed next to the server's.
 */
import { hasStoredServer, isHelperActive } from '../companion/companionSettings';
import { hasSongStore } from './songStorePlugin';

export const isDeviceSongHost = (): boolean =>
  hasSongStore() && !(hasStoredServer() && isHelperActive());
