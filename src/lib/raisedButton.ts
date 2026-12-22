/**
 * Style override of the primary contained button: a tactile "edge" under it (DESIGN.md §5)
 * [ID: LIB-RAISED-BUTTON]
 */
import { onHover } from './hover';

export function raisedButton(colors: { edge: string; hover: string }) {
  const edge = { boxShadow: `0 4px 0 ${colors.edge}` };
  return {
    ...edge,
    // Resting: MUI's `disableElevation` hover rule would drop the edge after a tap.
    ...onHover({ backgroundColor: colors.hover, ...edge }, edge),
    '&:active': { transform: 'translateY(2px)', boxShadow: `0 2px 0 ${colors.edge}` },
    '&.Mui-disabled': { boxShadow: 'none' },
  };
}
