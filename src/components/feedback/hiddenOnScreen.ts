/** In the accessibility tree, not on screen and not on paper. */
export const HIDDEN_ON_SCREEN = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  '@media print': { display: 'none' },
} as const;
