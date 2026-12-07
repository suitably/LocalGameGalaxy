/**
 * Item shapes and the z-order entries of the widget context menu [ID: GAME-TABLETOP-WIDGET-MENU-ITEMS]
 */
import type React from 'react';
import FlipToFrontIcon from '@mui/icons-material/FlipToFrontRounded';
import FlipToBackIcon from '@mui/icons-material/FlipToBackRounded';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownwardRounded';

export interface Item {
  key: string;
  icon: React.ReactNode;
  label: string;
  secondary?: string;
  run: () => void;
}
export type Entry = Item | 'divider';

export const Z_ITEMS = [
  { op: 'front', icon: FlipToFrontIcon, key: 'bringToFront' },
  { op: 'forward', icon: ArrowUpwardIcon, key: 'bringForward' },
  { op: 'backward', icon: ArrowDownwardIcon, key: 'sendBackward' },
  { op: 'back', icon: FlipToBackIcon, key: 'sendToBack' },
] as const;
