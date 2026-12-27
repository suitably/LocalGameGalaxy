import { describe, expect, it } from 'vitest';
import { baseTheme } from './theme';

const phone = baseTheme.breakpoints.down('sm');

describe('dialog theme defaults', () => {
  it('stacks DialogActions buttons on phones, primary on top', () => {
    const root = baseTheme.components?.MuiDialogActions?.styleOverrides?.root;
    expect(typeof root).toBe('function');
    const styles = (root as (p: { theme: typeof baseTheme }) => Record<string, unknown>)({
      theme: baseTheme,
    });
    expect(styles[phone]).toMatchObject({ flexDirection: 'column-reverse', gap: 8 });
  });

  it('caps non-fullScreen dialog papers on phones', () => {
    const paper = baseTheme.components?.MuiDialog?.styleOverrides?.paper;
    const styles = (paper as (p: { theme: typeof baseTheme }) => Record<string, unknown>)({
      theme: baseTheme,
    });
    const phoneStyles = styles[phone] as Record<string, Record<string, unknown>>;
    expect(phoneStyles['&:not(.MuiDialog-paperFullScreen)']).toMatchObject({
      margin: 16,
      maxHeight: 'calc(100dvh - 32px)',
    });
  });
});

describe('depth', () => {
  it('keeps cards and papers flat by default (DESIGN.md §5)', () => {
    expect(baseTheme.components?.MuiPaper?.defaultProps?.elevation).toBe(0);
  });
});
