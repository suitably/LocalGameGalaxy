/** `presentation` is the root of every MUI popover and drawer. */
const CONTROL_SELECTOR = [
  'header',
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="presentation"]',
].join(', ');

/** Keys inside the header, a dialog or a pop-up belong to that control, not to the song. */
export function isControlTarget(target: EventTarget | null): boolean {
  const element = target as Partial<Element> | null;
  return Boolean(element?.closest?.(CONTROL_SELECTOR));
}
