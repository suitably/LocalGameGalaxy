import { describe, it, expect } from 'vitest';
import {
  addParticipantIfAbsent,
  enrichQueueParticipants,
  withRequesterSinger,
} from './queueParticipantUtils';
import type { MelodiqProfile, ActivePlayer } from '../types';

describe('enrichQueueParticipants', () => {
  it('should correctly enrich a BOT player', () => {
    const activeSession: ActivePlayer[] = [{ profileId: 'BOT', deviceId: 'bot-device' }];
    const storedProfiles: MelodiqProfile[] = [];

    const result = enrichQueueParticipants(activeSession, storedProfiles);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      profileId: 'BOT',
      deviceId: 'bot-device',
      name: 'Bot',
      hue: 330,
      isRemote: false,
    });
  });

  it('should enrich player using stored profile', () => {
    const activeSession: ActivePlayer[] = [{ profileId: 'user1', deviceId: 'dev1' }];
    const storedProfiles: MelodiqProfile[] = [
      { id: 'user1', deviceId: 'dev1', name: 'Alice', hue: 120 },
    ];

    const result = enrichQueueParticipants(activeSession, storedProfiles);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      profileId: 'user1',
      deviceId: 'dev1',
      name: 'Alice',
      hue: 120,
      isRemote: false,
    });
  });

  it('should retain isRemote flag from active session if present', () => {
    const activeSession: ActivePlayer[] = [
      { profileId: 'user1', deviceId: 'dev1', isRemote: true },
    ];
    const storedProfiles: MelodiqProfile[] = [
      { id: 'user1', deviceId: 'dev1', name: 'Bob', hue: 200 },
    ];

    const result = enrichQueueParticipants(activeSession, storedProfiles);

    expect(result).toHaveLength(1);
    expect(result[0].isRemote).toBe(true);
  });

  it('should fallback gracefully when stored profile is missing', () => {
    const activeSession: ActivePlayer[] = [{ profileId: 'unknown', deviceId: 'dev2' }];
    const storedProfiles: MelodiqProfile[] = [];

    const result = enrichQueueParticipants(activeSession, storedProfiles);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      profileId: 'unknown',
      deviceId: 'dev2',
    });
  });
});

describe('withRequesterSinger / addParticipantIfAbsent', () => {
  const host = [{ profileId: 'p1', deviceId: 'p1' }];
  const connected = new Set(['dev-1']);

  it('adds the connected requesting phone as a remote singer', () => {
    const result = withRequesterSinger(host, 'dev-1', 'Ann', connected);
    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({
      deviceId: 'dev-1',
      profileId: 'dev-1',
      isRemote: true,
      name: 'Ann',
    });
  });

  it('keeps the list for host songs, unknown ids and unknown connections', () => {
    expect(withRequesterSinger(host, undefined, undefined, connected)).toBe(host);
    expect(withRequesterSinger(host, 'dev-2', 'Bob', connected)).toBe(host);
    expect(withRequesterSinger(host, 'dev-1', 'Ann', null)).toBe(host);
  });

  it('does not add a phone twice', () => {
    const list = [{ profileId: 'dev-1', deviceId: 'dev-1' }];
    expect(addParticipantIfAbsent(list, 'dev-1')).toBe(list);
  });
});
