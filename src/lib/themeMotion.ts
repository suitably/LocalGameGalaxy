import type { ThemeOptions } from '@mui/material/styles';
import { motion } from './themeTokens';

/** Two steps, one curve (DESIGN.md §6): every MUI key maps onto them, so no library default is left. */
export const transitions: NonNullable<ThemeOptions['transitions']> = {
  duration: {
    shortest: motion.duration.short,
    shorter: motion.duration.short,
    short: motion.duration.short,
    standard: motion.duration.standard,
    complex: motion.duration.standard,
    enteringScreen: motion.duration.standard,
    leavingScreen: motion.duration.standard,
  },
  easing: {
    easeInOut: motion.easing.standard,
    easeOut: motion.easing.standard,
    easeIn: motion.easing.standard,
    sharp: motion.easing.standard,
  },
};
