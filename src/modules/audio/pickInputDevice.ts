/** Dropdown value for "system default microphone". */
export const DEFAULT_INPUT_DEVICE = '';

/**
 * Picks the dropdown value: `preferredId` when that device is in the list, otherwise the
 * system default (unplugged or not selected).
 */
export function pickInputDevice(
  deviceIds: readonly string[],
  preferredId: string | null | undefined,
): string {
  return preferredId && deviceIds.includes(preferredId) ? preferredId : DEFAULT_INPUT_DEVICE;
}
