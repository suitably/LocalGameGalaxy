import { createElement } from 'react';
import { createSvgIcon } from '@mui/material/utils';

/** Material Icons has no eraser; drawn for this project on the same 24px grid. */
export const EraserIcon = createSvgIcon(
  createElement('path', {
    fillRule: 'evenodd',
    d: 'M15.1 3.5l5.4 5.4a1.5 1.5 0 0 1 0 2.1l-8 8H21v2H7.6l-4.1-4.1a1.5 1.5 0 0 1 0-2.1L13 3.5a1.5 1.5 0 0 1 2.1 0zM5.4 15.9L8.5 19h1.2l2.4-2.4-4.2-4.2z',
  }),
  'Eraser',
);
