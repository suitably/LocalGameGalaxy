import { useMediaQuery } from '@mui/material';
import { isPhoneScreen } from '../logic/stageLanes';

/** This device is a phone: one singer's own screen, not a shared one (rule in `stageLanes.ts`). */
export const usePhoneScreen = (): boolean => {
  const coarsePointer = useMediaQuery('(pointer: coarse)');
  if (typeof window === 'undefined') return false;
  return isPhoneScreen(coarsePointer, window.screen.width, window.screen.height);
};

/**
 * Portrait phone: too narrow for side-by-side lanes, so duet lyrics and pitch lanes stack.
 * Holds for the phone as mic and for the phone as standalone host alike; a TV or tablet keeps
 * the side-by-side layout.
 */
const STACKED_STAGE_QUERY = '(orientation: portrait) and (max-width: 719.95px)';

export const useStackedStage = (): boolean => useMediaQuery(STACKED_STAGE_QUERY);
