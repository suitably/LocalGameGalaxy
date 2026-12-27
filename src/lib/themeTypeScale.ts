/**
 * MUI's own component sizes (13px, 15px) mapped onto the type scale of DESIGN.md §3.2:
 * `small` 0.875rem, `caption` 0.75rem, `body` 1rem.
 */
export const buttonSizes = {
  sizeSmall: { fontSize: '0.875rem' },
  sizeLarge: { fontSize: '1rem' },
} as const;

export const chipSizes = {
  root: { fontSize: '0.875rem' },
  sizeSmall: { fontSize: '0.75rem' },
} as const;
