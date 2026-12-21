/**
 * Centralized Storage Service [ID: LIB-STORAGE]
 * Public entry point: re-exports the storage core (`./storageCore`) and adds the one deprecated
 * feature-settings delegate that still has a caller. The settings modules import `./storageCore`
 * directly, which keeps the import graph acyclic (docs/tech/coding-conventions.md).
 */

import { storage as coreStorage } from './storageCore';
import * as companion from './companion/companionSettings';

export { STORAGE_KEYS, STORAGE_PREFIXES, sessionStorageSafe } from './storageCore';

export const storage = Object.assign(coreStorage, {
  /** @deprecated Use `isHelperActive` from `lib/companion/companionSettings`. */
  isHelperActive: () => companion.isHelperActive(),
});

/** @deprecated Import from `lib/push/pushSettings`. */
export { generateUserNtfyTopic } from './push/pushSettings';
