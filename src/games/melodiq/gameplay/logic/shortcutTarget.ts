const CONTROL_SELECTOR = 'header, [role="dialog"], [role="menu"]';

/** Keys inside the header, its menu or a dialog belong to that control, not to the song. */
export function isControlTarget(target: EventTarget | null): boolean {
  const element = target as Partial<Element> | null;
  return Boolean(element?.closest?.(CONTROL_SELECTOR));
}
