/**
 * Whether the host of a room card game plays or its device is the table [ID: HOOK-TABLETOP-SCRIPT-HOST-SEAT]
 *
 * The last choice stays for the evening: `STORAGE_KEYS.TABLETOP_HOST_SEAT` in the session storage,
 * for every card game and room. Without one a phone plays, because somebody holds it (#1375); a
 * larger screen is the table once the guests alone are enough for the game.
 */
import { useState } from 'react';
import { useIsPhone, useIsShortLandscape } from '../../../../hooks/useBreakpoint';
import { sessionStorageSafe, STORAGE_KEYS } from '../../../../lib/storage';

export type HostSeatChoice = 'play' | 'table';

function stored(): HostSeatChoice | null {
  const value = sessionStorageSafe.get(STORAGE_KEYS.TABLETOP_HOST_SEAT);
  return value === 'play' || value === 'table' ? value : null;
}

export function useHostSeatChoice(guestsAreEnough: boolean) {
  const upright = useIsPhone();
  const sideways = useIsShortLandscape();
  const [chosen, setChosen] = useState(stored);
  const choose = (next: HostSeatChoice) => {
    sessionStorageSafe.set(STORAGE_KEYS.TABLETOP_HOST_SEAT, next);
    setChosen(next);
  };
  const byDefault = guestsAreEnough && !upright && !sideways ? 'table' : 'play';
  return [chosen ?? byDefault, choose] as const;
}
