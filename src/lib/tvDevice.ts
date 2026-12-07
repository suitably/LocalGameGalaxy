/**
 * Android TV detection [ID: LIB-TV-DEVICE]
 *
 * The native app asks Android whether it runs on a TV (`TvDevicePlugin.java`: UI mode
 * television or the leanback feature). Browsers and the plugin-less app answer false.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

interface TvDevicePlugin {
  isTelevision(): Promise<{ television: boolean }>;
}

const TvDevice = registerPlugin<TvDevicePlugin>('TvDevice');

/** True when the native app runs on an Android TV. */
export async function isTvDevice(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    return (await TvDevice.isTelevision()).television === true;
  } catch {
    return false; // an APK built before the plugin
  }
}
