/**
 * Which notification channels this device can offer, decided before the system permission prompt
 * is ever shown [ID: LIB-PUSH-CHANNELS]
 */
import type { NotificationMethod } from './pushTypes';

/** What a user can pick: the system's own push (Web Push via Apple/Google), the ntfy app, or both. */
export type NotificationChoice = 'device' | 'ntfy' | 'both';

/**
 * State of the system channel on this device:
 * `available` can be asked for, `active` is granted, `install-first` is iOS outside the installed
 * app, `blocked` was denied in the browser, `unsupported` has no notification API at all.
 */
export type DeviceChannelStatus =
  'available' | 'active' | 'install-first' | 'blocked' | 'unsupported';

export type NotificationPermissionState =
  'unsupported' | 'prompt' | 'default' | 'granted' | 'denied';

export function getDeviceChannelStatus(
  permission: NotificationPermissionState,
  needsInstall: boolean,
): DeviceChannelStatus {
  if (permission === 'granted') return 'active';
  if (needsInstall) return 'install-first';
  if (permission === 'denied') return 'blocked';
  if (permission === 'unsupported') return 'unsupported';
  return 'available';
}

/** The system channel is recommended whenever one tap can turn it on; otherwise ntfy. */
export function recommendedChoice(status: DeviceChannelStatus): 'device' | 'ntfy' {
  return status === 'available' || status === 'active' ? 'device' : 'ntfy';
}

/**
 * The stored method after a choice. Picking the device keeps a stored `webpush`, which is the same
 * choice, and otherwise goes back to `auto`.
 */
export function methodForChoice(
  choice: NotificationChoice,
  current: NotificationMethod,
): NotificationMethod {
  if (choice !== 'device') return choice;
  return current === 'webpush' ? 'webpush' : 'auto';
}

/**
 * The choice a stored method stands for. `auto` is also the value before anything was chosen, so
 * it only counts as "this device" once notifications are allowed here.
 */
export function choiceForMethod(
  method: NotificationMethod,
  status: DeviceChannelStatus,
): NotificationChoice | null {
  if (method === 'ntfy' || method === 'both') return method;
  return method === 'webpush' || status === 'active' ? 'device' : null;
}

/**
 * Whether to open the chooser unasked (e.g. when a game with turn notifications opens): only
 * while nothing is decided yet — not granted, not on ntfy, and not answered with "Not now".
 */
export function shouldAskForChannel(
  status: DeviceChannelStatus,
  method: NotificationMethod,
  dismissed: boolean,
): boolean {
  return status !== 'active' && method !== 'ntfy' && !dismissed;
}
