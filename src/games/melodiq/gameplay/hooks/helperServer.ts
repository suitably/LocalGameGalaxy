import { storage, STORAGE_KEYS } from '../../../../lib/storage';

/** Configured companion-server base URL without a trailing slash. */
export const getHelperUrl = () => {
  return storage.get(STORAGE_KEYS.HELPER_URL, 'http://localhost:3000').replace(/\/$/, '');
};

/** Configured companion-server token (empty when none). */
export const getHelperToken = () => {
  return storage.get(STORAGE_KEYS.HELPER_TOKEN, '');
};
