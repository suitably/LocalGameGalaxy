/** Text of the yellow main buttons on the page, in DOM order (DESIGN.md §6: one per view). */
export const primaryButtons = (): (string | null)[] =>
  [...document.querySelectorAll('.MuiButton-containedPrimary')].map((b) => b.textContent);
