import { describe, expect, it, vi } from 'vitest';
import type { QueueItem } from '../hooks/queueContext';
import { handleParticipantsEvent, type ParticipantsHostDeps } from './songParticipants';
import { toggleParticipant } from './queueParticipantUtils';
import type { MelodiqParticipant } from '../types';

describe('participants.toggle authorisation (audit)', () => {
  it('a guest cannot remove another singer through profile.peerId', () => {
    const victim = { profileId: 'victim', deviceId: 'victim', name: 'V' } as MelodiqParticipant;
    let participants: MelodiqParticipant[] = [victim];
    const deps: ParticipantsHostDeps = {
      getRole: () => 'guest',
      getPeer: () => ({ peerId: 'p_guest', name: 'G' }),
      getQueue: () => [] as QueueItem[],
      toggle: vi.fn((_t, deviceId, profile) => {
        participants = toggleParticipant(participants, deviceId, profile);
      }),
      reorder: vi.fn(),
      onDenied: vi.fn(),
    };
    handleParticipantsEvent(
      {
        type: 'participants.toggle',
        from: 'guest',
        deviceId: 'guest',
        profile: { peerId: 'victim' },
      },
      deps,
    );
    expect(participants.some((p) => p.deviceId === 'victim')).toBe(true);
  });
});
