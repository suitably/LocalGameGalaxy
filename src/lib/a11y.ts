import type { KeyboardEvent, MouseEvent } from 'react';

export interface ClickableProps {
  role: 'button';
  tabIndex: 0;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Props that make a non-semantic element (Box, Paper, div) operable like a button:
 * focusable, announced as a button, activated by click, Enter and Space.
 * Prefer a real `ButtonBase`/`CardActionArea` when the look allows it; add an
 * `aria-label` when the element has no text.
 */
export function clickableProps(onActivate: () => void): ClickableProps {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: () => onActivate(),
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return; // keys typed inside nested controls
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    },
  };
}

/**
 * Paper props that name a MUI `Dialog` without a `DialogTitle` (`slotProps={{ paper: … }}`). The
 * `Dialog` puts `role="dialog"` on its paper and always points `aria-labelledby` at a title; without
 * one that id does not exist. An `aria-label` on the `Dialog` itself lands on the wrong element.
 */
export const dialogName = (label: string) => ({
  'aria-label': label,
  'aria-labelledby': undefined,
});
