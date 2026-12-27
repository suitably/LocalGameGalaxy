import type { PlayerId, PlayerPowerState } from './types';

/** The player the Guardian protected last night and may not choose tonight, or `null`. */
export const lastNightsProtected = (
  powerState: PlayerPowerState | undefined,
  round: number,
): PlayerId | null =>
  powerState?.lastProtected?.round === round - 1 ? powerState.lastProtected.id : null;
