// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { universalPartyManager, type PartyRoomState } from '../logic/universalPartyManager';
import { useHostSeat, type HostSeat } from './useHostSeat';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => vi.restoreAllMocks());

describe('useHostSeat', () => {
  it('says whether this device or another one hosts the room, and follows a change', () => {
    let state: PartyRoomState | null = null;
    let notify: (s: PartyRoomState) => void = () => {};
    vi.spyOn(universalPartyManager, 'getMyPlayerId').mockReturnValue('me');
    vi.spyOn(universalPartyManager, 'resumePresence').mockImplementation(() => {});
    vi.spyOn(universalPartyManager, 'getRoomState').mockImplementation(() => state);
    vi.spyOn(universalPartyManager, 'onPartyUpdate').mockImplementation((cb) => {
      notify = cb;
      return () => {};
    });
    let seat: HostSeat = null;
    function Page() {
      seat = useHostSeat('ABCD');
      return null;
    }
    const root = createRoot(document.createElement('div'));
    act(() => root.render(createElement(Page)));
    expect(seat).toBeNull();

    const hostedBy = (hostId: string) =>
      act(() => {
        state = { roomId: 'ABCD', hostId } as PartyRoomState;
        notify(state);
      });
    hostedBy('me');
    expect(seat).toBe('self');
    hostedBy('them');
    expect(seat).toBe('other');
    // The former host leaves the party: the state is gone without a word
    act(() => {
      state = null;
      root.render(createElement(Page));
    });
    expect(seat).toBe('other');
    // A host that leaves is no longer offered the room it left
    hostedBy('me');
    act(() => {
      state = null;
      root.render(createElement(Page));
    });
    expect(seat).toBeNull();
    act(() => root.unmount());
  });
});
