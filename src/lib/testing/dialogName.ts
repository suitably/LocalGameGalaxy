/** Name of the open dialog as a browser computes it: `aria-labelledby` only counts when the element exists. */
export function openDialogName(): string | undefined {
  const dialog = document.querySelector('[role="dialog"]');
  if (!dialog) throw new Error('no dialog');
  const title = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '');
  return title?.textContent ?? dialog.getAttribute('aria-label') ?? undefined;
}

/** Presses the button with this text. */
export function pressButton(text: string): void {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === text);
  if (!button) throw new Error(`no button "${text}"`);
  button.click();
}
