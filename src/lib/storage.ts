/**
 * Centralized Storage Service [ID: LIB-STORAGE]
 * Public entry point of the storage core (`./storageCore`). The settings modules import
 * `./storageCore` directly, which keeps the import graph acyclic (docs/tech/coding-conventions.md).
 */
export { storage, STORAGE_KEYS, STORAGE_PREFIXES, sessionStorageSafe } from './storageCore';

/** @deprecated Import from `lib/push/pushSettings`. */
export { generateUserNtfyTopic } from './push/pushSettings';
