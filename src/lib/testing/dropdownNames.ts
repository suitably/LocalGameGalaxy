/**
 * The name a screen reader says for an element: the texts `aria-labelledby` points to (ids that do
 * not exist count for nothing), else `aria-label`.
 */
export function accessibleName(el: Element): string {
  const texts = (el.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '');
  return texts.join(' ').trim() || (el.getAttribute('aria-label') ?? '');
}

/** The names of all dropdowns on the page, in page order; '' for one without a name. */
export function dropdownNames(): string[] {
  return [...document.querySelectorAll('[role="combobox"]')].map(accessibleName);
}
