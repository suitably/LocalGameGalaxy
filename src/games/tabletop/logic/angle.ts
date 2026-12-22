/** One value per orientation: whole degrees in 0–359 [ID: LOGIC-TABLETOP-ANGLE] */
export const normalizeDeg = (deg: number): number => ((Math.round(deg || 0) % 360) + 360) % 360;
