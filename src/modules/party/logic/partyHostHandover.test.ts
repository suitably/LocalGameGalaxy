import { describe, expect, it, vi } from 'vitest';
import {
  HANDOVER_GRACE_MS,
  applyHostChange,
  watchHostChanges,
  type HandoverLinks,
} from './partyHostHandover';
import type { PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const WD = '192.168.1.20:47800:AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';

function fakeLinks() {
  const calls: string[] = [];
  const links: HandoverLinks = {
    openHost: (roomId, selfId) => void calls.push(`openHost ${roomId} ${selfId}`),
    closeHost: (roomId) => void calls.push(`closeHost ${roomId}`),
    linkTo: (roomId, selfId, join) => void calls.push(`linkTo ${roomId} ${selfId} ${join === WD}`),
    unlink: (roomId) => void calls.push(`unlink ${roomId}`),
  };
  return { calls, links };
}

const state = (hostId: string, hostJoin?: string): PartyRoomState => ({
  roomId: 'R',
  hostId,
  status: 'lobby',
  activeGame: null,
  players: ['host', 'anna', 'ben'].map((id) => ({
    id,
    name: id,
    avatarColor: '#000',
    isHost: id === hostId,
    score: 0,
    joinedAt: 1,
    hostJoin: id === hostId ? hostJoin : undefined,
  })),
  updatedAt: 1,
});

/** A room whose states the test pushes; `after` runs at once and records the delay. */
function watch(selfId: string) {
  const { calls, links } = fakeLinks();
  let push: (s: PartyRoomState) => void = () => undefined;
  const delays: number[] = [];
  const stop = watchHostChanges(
    (listener) => {
      push = listener;
      return () => (push = () => undefined);
    },
    () => selfId,
    links,
    (run, ms) => {
      delays.push(ms);
      run();
    },
  );
  return { calls, delays, push: (s: PartyRoomState) => push(s), stop };
}

describe('host change → connections', () => {
  it('does nothing on the first state and while the host stays', () => {
    const { calls, push } = watch('anna');
    push(state('host', WD));
    push(state('host', WD));
    expect(calls).toEqual([]);
  });

  it('moves a guest to the new host’s listener', () => {
    const { calls, delays, push } = watch('anna');
    push(state('host'));
    push(state('ben', WD));
    expect(calls).toEqual(['linkTo R anna true']);
    expect(delays).toEqual([]);
  });

  it('opens the new host’s side', () => {
    const { calls, push } = watch('ben');
    push(state('host'));
    push(state('ben', WD));
    expect(calls).toEqual(['openHost R ben']);
  });

  it('lets the old host close after a grace period and then follow as a guest', () => {
    const { calls, delays, push } = watch('host');
    push(state('host'));
    push(state('ben', WD));
    expect(delays).toEqual([HANDOVER_GRACE_MS]);
    expect(calls).toEqual(['closeHost R', 'linkTo R host true']);
  });

  it('drops the direct connection when the new host has no listener', () => {
    const guest = watch('anna');
    guest.push(state('host', WD));
    guest.push(state('ben'));
    expect(guest.calls).toEqual(['unlink R']);

    const oldHost = watch('host');
    oldHost.push(state('host', WD));
    oldHost.push(state('ben'));
    expect(oldHost.calls).toEqual(['closeHost R', 'unlink R']);
  });

  it('stops with its unsubscribe, and applyHostChange ignores "none"', () => {
    const { calls, push, stop } = watch('anna');
    push(state('host'));
    stop();
    push(state('ben', WD));
    const { links } = fakeLinks();
    applyHostChange({ kind: 'none' }, 'R', 'anna', links, () => undefined);
    expect(calls).toEqual([]);
  });
});
