/**
 * Local network permission [ID: LIB-LOCAL-NETWORK]
 *
 * Android 17 (API 37) only lets the app reach LAN devices (companion server, peers, TV pairing)
 * after a runtime permission (`LocalNetworkPlugin.java`). Browsers need no such request.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { storage, STORAGE_KEYS } from './storage';

interface LocalNetworkPlugin {
  status(): Promise<{ state: string }>;
  request(): Promise<{ state: string }>;
}

const LocalNetwork = registerPlugin<LocalNetworkPlugin>('LocalNetwork');

/** True while the permission is neither decided nor already explained to the user. */
export async function needsLocalNetworkPrompt(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (storage.get(STORAGE_KEYS.LOCAL_NETWORK_PROMPTED) === 'true') return false;
  try {
    return (await LocalNetwork.status()).state.startsWith('prompt');
  } catch {
    return false; // an APK built before the plugin
  }
}

/** Remembers that the explanation was shown; with `allow`, opens the Android permission dialog. */
export async function answerLocalNetworkPrompt(allow: boolean): Promise<void> {
  storage.set(STORAGE_KEYS.LOCAL_NETWORK_PROMPTED, 'true');
  if (!allow) return;
  try {
    await LocalNetwork.request();
  } catch (error) {
    console.warn('Local network permission request failed', error);
  }
}
