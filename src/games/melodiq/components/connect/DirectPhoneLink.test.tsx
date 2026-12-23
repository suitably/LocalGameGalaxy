// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partyMailbox } from '../../../../modules/party/logic/partyMailbox';
import { DirectPhoneLink } from './DirectPhoneLink';

// The host's QR code offers a direct connection, so its room always has a star (ADR-0014)
vi.mock('../../../../modules/room-game/roomStar', async (original) => ({
  ...(await original<object>()),
  isRoomStarConnected: () => true,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const expandedAfter = (downSince: number | null, ms: number) => {
  vi.spyOn(partyMailbox, 'disconnectedSince', 'get').mockReturnValue(downSince);
  const box = document.createElement('div');
  const root = createRoot(box);
  act(() => root.render(<DirectPhoneLink room="MYROOM" url="https://app.test/x" />));
  act(() => void vi.advanceTimersByTime(ms));
  const expanded = box.querySelector('button')?.getAttribute('aria-expanded');
  act(() => root.unmount());
  return expanded;
};

describe('DirectPhoneLink (#1268)', () => {
  it('opens by itself when no broker answers, also while the QR code offers a star', () => {
    expect(expandedAfter(Date.now(), 4000)).toBe('false');
    expect(expandedAfter(Date.now(), 12_000)).toBe('true');
  });

  it('stays closed while a broker is connected', () => {
    expect(expandedAfter(null, 12_000)).toBe('false');
  });
});
