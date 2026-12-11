/** Grid columns per breakpoint (MUI grid size: 12 = full row). */
export interface GridSizes {
  xs: number;
  sm: number;
  md: number;
  lg: number;
}

/** Column widths of a song card for the card-size setting (`custom` = target cards per row on lg). */
export function cardGridSizes(cardSize: string, customTarget: number): GridSizes {
  switch (cardSize) {
    case 'medium':
      return { xs: 6, sm: 4, md: 4, lg: 3 };
    case 'large':
      return { xs: 12, sm: 6, md: 4, lg: 3 };
    case 'custom': {
      const target = Number.isFinite(customTarget) ? customTarget : 6;
      const items = (factor: number) => Math.max(1, Math.round(target * factor));
      return {
        xs: 12 / items(0.33),
        sm: 12 / items(0.5),
        md: 12 / items(0.75),
        lg: 12 / Math.max(1, target),
      };
    }
    default:
      return { xs: 6, sm: 4, md: 3, lg: 2 };
  }
}
