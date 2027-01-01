/**
 * The server address, token or on/off switch changed. Send it with `notifyServerConnectionChanged`,
 * never alone: views of the Melodiq settings have to reload too.
 */
const SERVER_CONNECTION_EVENT = 'server_connection_updated';

/**
 * Window event that tells open views the companion-server connection or the Melodiq settings
 * changed. The name is historical; `useDeviceConnectionSettings` dispatches the per-game
 * `${gameId}_settings_updated` variant, which is this event for gameId `melodiq`.
 */
export const COMPANION_SETTINGS_EVENT = 'melodiq_settings_updated';

/**
 * What a change carries. No detail means "reload everything"; with a detail, listeners reload only
 * when a key they care about is present. Other settings keys travel along untyped.
 */
export interface CompanionSettingsChange {
  helperUrl?: unknown;
  enableHelper?: unknown;
  helperToken?: unknown;
  forceReload?: unknown;
  signalingUrl?: unknown;
  [otherSetting: string]: unknown;
}

/** Whether a change may concern the server's address, key or on/off switch, so its data is loaded again. */
export function concernsServerConnection(detail: CompanionSettingsChange | undefined): boolean {
  return (
    !detail ||
    detail.helperUrl !== undefined ||
    detail.enableHelper !== undefined ||
    detail.helperToken !== undefined ||
    Boolean(detail.forceReload)
  );
}

/** Announces a changed connection or settings; omit `detail` when anything may have changed. */
export function notifyCompanionSettingsChanged(detail?: CompanionSettingsChange): void {
  window.dispatchEvent(
    detail === undefined
      ? new Event(COMPANION_SETTINGS_EVENT)
      : new CustomEvent(COMPANION_SETTINGS_EVENT, { detail }),
  );
}

/** Calls `listener` on every change (detail is undefined for "anything changed"); returns the cleanup. */
export function onCompanionSettingsChanged(
  listener: (detail: CompanionSettingsChange | undefined) => void,
): () => void {
  const handle = (e: Event) =>
    listener((e as CustomEvent<CompanionSettingsChange | undefined>)?.detail);
  window.addEventListener(COMPANION_SETTINGS_EVENT, handle);
  return () => window.removeEventListener(COMPANION_SETTINGS_EVENT, handle);
}

/** Announces a changed server connection to everything that shows or uses it. */
export function notifyServerConnectionChanged(): void {
  window.dispatchEvent(new Event(SERVER_CONNECTION_EVENT));
  notifyCompanionSettingsChanged();
}

/** Calls `listener` when the server connection changed; returns the cleanup. */
export function onServerConnectionChanged(listener: () => void): () => void {
  const handle = () => listener();
  window.addEventListener(SERVER_CONNECTION_EVENT, handle);
  return () => window.removeEventListener(SERVER_CONNECTION_EVENT, handle);
}
