import { describe, expect, it, vi } from 'vitest';
import type { QueueItem } from '../hooks/useQueue';
import {
  canEditParticipants,
  CURRENT_SONG,
  handleParticipantsEvent,
  parseParticipantsRequest,
  queuedSong,
  reorderRequest,
  toggleRequest,
  type ParticipantsHostDeps,
} from './songParticipants';

const ROLES: Record<string, string> = {
  dev_admin: 'admin',
  dev_contrib: 'queue_contributor',
  dev_singer: 'singer',
};

const entry = (id: string, requesterId: string) => ({ id, requesterId }) as QueueItem;
const queue = [entry('own', 'dev_contrib'), entry('other', 'dev_admin')];

function harness() {
  const deps = {
    getRole: (id: string) => ROLES[id],
    getPeer: (id: string) =>
      id in ROLES ? { peerId: `p_${id}`, name: `N ${id}`, hue: 7 } : undefined,
    getQueue: () => queue,
    toggle: vi.fn<ParticipantsHostDeps['toggle']>(),
    reorder: vi.fn<ParticipantsHostDeps['reorder']>(),
    onDenied: vi.fn<NonNullable<ParticipantsHostDeps['onDenied']>>(),
  };
  /** Sends what a phone would build, stamped with its sender. */
  const send = (from: string, payload: object) =>
    handleParticipantsEvent({ ...payload, from }, deps);
  return { deps, send };
}

describe('participants requests', () => {
  it('builds the same request for the playing song and a queue entry (itemId only differs)', () => {
    expect(toggleRequest(CURRENT_SONG, 'd', { name: 'N', hue: 3 })).toEqual({
      type: 'participants.toggle',
      deviceId: 'd',
      profile: { name: 'N', hue: 3, isRemote: undefined, peerId: undefined },
    });
    expect(toggleRequest(queuedSong('i'), 'd')).toMatchObject({ itemId: 'i', deviceId: 'd' });
    expect(reorderRequest(CURRENT_SONG, 0, 2)).toEqual({
      type: 'participants.reorder',
      startIndex: 0,
      endIndex: 2,
    });
    expect(reorderRequest(queuedSong('i'), 1, 0)).toEqual({
      type: 'participants.reorder',
      itemId: 'i',
      startIndex: 1,
      endIndex: 0,
    });
  });

  it('parses valid requests and drops unknown profile fields', () => {
    expect(
      parseParticipantsRequest({
        type: 'participants.toggle',
        from: 'a',
        itemId: 'i',
        deviceId: 'd',
        profile: { name: 'N', hue: 3, deviceId: 'd', extra: 1 },
      }),
    ).toEqual({
      type: 'participants.toggle',
      from: 'a',
      itemId: 'i',
      deviceId: 'd',
      profile: { name: 'N', hue: 3 },
    });
    expect(
      parseParticipantsRequest({
        type: 'participants.reorder',
        from: 'a',
        startIndex: 0,
        endIndex: 2,
      }),
    ).toEqual({ type: 'participants.reorder', from: 'a', startIndex: 0, endIndex: 2 });
  });

  it('rejects malformed requests and the two former request families', () => {
    const bad = [
      { type: 'participants.toggle' },
      { type: 'participants.toggle', from: 'x' },
      { type: 'participants.toggle', from: 'x', deviceId: 'd', itemId: '' },
      { type: 'participants.reorder', from: 'x', startIndex: -1, endIndex: 0 },
      { type: 'queue.toggle_participant', from: 'x', itemId: 'i', deviceId: 'd' },
      { type: 'current_participants.toggle', from: 'x', deviceId: 'd' },
      null,
    ];
    for (const data of bad) expect(parseParticipantsRequest(data)).toBeNull();
  });
});

describe('canEditParticipants', () => {
  it('managers edit every song; contributors only queue entries they added', () => {
    for (const role of ['admin', 'queue_manager']) {
      expect(canEditParticipants(role, CURRENT_SONG, queue, 'x')).toBe(true);
      expect(canEditParticipants(role, queuedSong('other'), queue, 'x')).toBe(true);
    }
    expect(canEditParticipants('queue_contributor', queuedSong('own'), queue, 'dev_contrib')).toBe(
      true,
    );
    expect(
      canEditParticipants('queue_contributor', queuedSong('other'), queue, 'dev_contrib'),
    ).toBe(false);
    expect(canEditParticipants('queue_contributor', CURRENT_SONG, queue, 'dev_contrib')).toBe(
      false,
    );
    expect(canEditParticipants('singer', queuedSong('own'), queue, 'dev_singer')).toBe(false);
  });
});

describe('handleParticipantsEvent', () => {
  it('lets everyone toggle themselves on any song (device id or peer id)', () => {
    const { deps, send } = harness();
    send('dev_singer', toggleRequest(CURRENT_SONG, 'dev_singer'));
    send('dev_singer', { type: 'participants.toggle', itemId: 'other', deviceId: 'p_dev_singer' });
    expect(deps.toggle.mock.calls).toEqual([
      [CURRENT_SONG, 'dev_singer', { name: 'N dev_singer', hue: 7 }],
      [queuedSong('other'), 'p_dev_singer', { name: 'N dev_singer', hue: 7 }],
    ]);
    expect(deps.onDenied).not.toHaveBeenCalled();
  });

  it('applies one edit rule to toggling others and to reordering', () => {
    const { deps, send } = harness();
    // Denied: singer on anything, contributor on the playing song and on foreign entries
    send('dev_singer', toggleRequest(CURRENT_SONG, 'dev_admin'));
    send('dev_singer', reorderRequest(queuedSong('own'), 0, 1));
    send('dev_contrib', toggleRequest(CURRENT_SONG, 'dev_x'));
    send('dev_contrib', reorderRequest(queuedSong('other'), 0, 1));
    expect(deps.toggle).not.toHaveBeenCalled();
    expect(deps.reorder).not.toHaveBeenCalled();
    expect(deps.onDenied).toHaveBeenCalledTimes(4);

    // Allowed: contributor on its own entry, admin everywhere
    send('dev_contrib', toggleRequest(queuedSong('own'), 'dev_x', { name: 'X' }));
    send('dev_contrib', reorderRequest(queuedSong('own'), 0, 1));
    send('dev_admin', toggleRequest(CURRENT_SONG, 'dev_singer'));
    send('dev_admin', reorderRequest(CURRENT_SONG, 1, 0));
    expect(deps.toggle.mock.calls.map(([target, id]) => [target, id])).toEqual([
      [queuedSong('own'), 'dev_x'],
      [CURRENT_SONG, 'dev_singer'],
    ]);
    expect(deps.reorder.mock.calls).toEqual([
      [queuedSong('own'), 0, 1],
      [CURRENT_SONG, 1, 0],
    ]);
  });

  it('ignores unknown senders and other room events', () => {
    const { deps, send } = harness();
    send('stranger', toggleRequest(CURRENT_SONG, 'stranger'));
    send('dev_admin', { type: 'queue.add', songId: 's' });
    expect(deps.toggle).not.toHaveBeenCalled();
    expect(deps.onDenied).not.toHaveBeenCalled();
  });
});
