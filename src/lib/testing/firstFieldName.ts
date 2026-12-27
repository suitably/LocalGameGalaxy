/** Name of the first text field, without what `placeholder` would add. */
export function firstFieldName(): string | null | undefined {
  const input = document.querySelector('input');
  if (!input) throw new Error('no text field');
  const caption = document.getElementById(input.getAttribute('aria-labelledby') ?? '');
  return caption?.textContent ?? input.getAttribute('aria-label');
}
