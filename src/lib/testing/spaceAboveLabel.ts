/**
 * Test-only: the CSS space in pixels between the top of a dialog's content, which cuts off what
 * reaches above it, and the field in it with this label. Counts paddings and margins only: no
 * layout here, so only for a field with nothing above it.
 */
export function spaceAboveLabel(label: string): number {
  const field = [...document.querySelectorAll('.MuiDialogContent-root .MuiFormControl-root')].find(
    (el) => el.querySelector('label')?.textContent === label,
  );
  if (!field) throw new Error(`No field "${label}" in a dialog`);
  const px = (value: string) => parseFloat(value) || 0;
  let space = px(getComputedStyle(field).marginTop);
  for (let el = field; !el.matches('.MuiDialogContent-root');) {
    el = el.parentElement!;
    const { marginTop, paddingTop } = getComputedStyle(el);
    space += px(paddingTop) + (el.matches('.MuiDialogContent-root') ? 0 : px(marginTop));
  }
  return space;
}
