import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { SettingsState } from './settingsStorage';

/** Helper setup carried by a link: `?helperUrl=…&token=…` (or `apiKey`). */
export interface HelperSetupParams {
  helperUrl: string | null;
  token: string | null;
}

/** The helper setup in a query string, or `null` when it carries none. */
export function readHelperSetupParams(search: string): HelperSetupParams | null {
  const params = new URLSearchParams(search);
  const helperUrl = params.get('helperUrl') || null;
  const token = params.get('token') || params.get('apiKey') || null;
  return helperUrl || token ? { helperUrl, token } : null;
}

/** Settings as they load once the setup is stored: a helper URL also switches the helper on. */
export function withHelperSetup(
  settings: SettingsState,
  setup: HelperSetupParams | null,
): SettingsState {
  if (!setup?.helperUrl) return settings;
  return { ...settings, helperUrl: setup.helperUrl, enableHelper: true };
}

/** Stores a helper setup; what it does not carry stays as it is. */
export function storeHelperSetup({ helperUrl, token }: HelperSetupParams): void {
  if (helperUrl) {
    storage.set(STORAGE_KEYS.HELPER_URL, helperUrl);
    storage.set(STORAGE_KEYS.HELPER_ACTIVE, 'true');
  }
  if (token) storage.set(STORAGE_KEYS.HELPER_TOKEN, token);
}

/**
 * Stores the helper setup of the current URL and removes it from the address bar (no reload).
 * Returns whether the URL carried one.
 */
export function consumeHelperSetupFromUrl(): boolean {
  const setup = readHelperSetupParams(window.location.search);
  if (!setup) return false;

  storeHelperSetup(setup);
  const params = new URLSearchParams(window.location.search);
  params.delete('helperUrl');
  params.delete('token');
  params.delete('apiKey');

  const newUrl =
    window.location.pathname +
    (params.toString() ? `?${params.toString()}` : '') +
    window.location.hash;
  window.history.replaceState({}, '', newUrl);
  return true;
}
