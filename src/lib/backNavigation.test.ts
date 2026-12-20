import { describe, expect, it, vi } from 'vitest';
import { resolveBackAction } from './backNavigation';

const base = {
  modalOpen: false,
  runHandlers: () => false,
  homeActionPresent: false,
  pathname: '/x',
};

describe('resolveBackAction', () => {
  it('closes a modal first and skips handlers', () => {
    const runHandlers = vi.fn(() => true);
    expect(resolveBackAction({ ...base, modalOpen: true, runHandlers })).toBe('close-modal');
    expect(runHandlers).not.toHaveBeenCalled();
  });
  it('lets registered handlers win over the home action', () => {
    expect(resolveBackAction({ ...base, runHandlers: () => true, homeActionPresent: true })).toBe(
      'handled',
    );
  });
  it('uses the home action like the header arrow', () => {
    expect(resolveBackAction({ ...base, homeActionPresent: true })).toBe('home-action');
  });
  it('exits on the hub and falls back to the header default elsewhere', () => {
    expect(resolveBackAction({ ...base, pathname: '/' })).toBe('exit-app');
    expect(resolveBackAction(base)).toBe('header-default');
  });
});
