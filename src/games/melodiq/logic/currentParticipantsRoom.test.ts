import { describe, expect, it } from 'vitest';
import {
  currentParticipantsAllows,
  currentParticipantsReducer,
  INITIAL_CURRENT_PARTICIPANTS,
} from './currentParticipantsRoom';
import { moveParticipant, toggleParticipant } from './queueParticipantUtils';
import { buildSelectableProfiles } from '../components/queueParticipantTypes';

describe('currentParticipantsRoom', () => {
  it('mirrors the host list and accepts it only from the host', () => {
    const list = [{ deviceId: 'a' }];
    const selectable = [{ id: 'a', name: 'A' }];
    const action = { type: 'HOST_CURRENT_PARTICIPANTS' as const, participants: list, selectable };
    const next = currentParticipantsReducer(INITIAL_CURRENT_PARTICIPANTS, action);
    expect(next.participants).toBe(list);
    expect(next.selectable).toBe(selectable);
    const allows = currentParticipantsAllows('host');
    expect(allows(INITIAL_CURRENT_PARTICIPANTS, action, 'host')).toBe(true);
    expect(allows(INITIAL_CURRENT_PARTICIPANTS, action, 'admin')).toBe(false);
  });
});

describe('toggleParticipant / moveParticipant', () => {
  it('removes by device id, profile id or peer id and adds otherwise', () => {
    const list = [{ deviceId: 'd1', profileId: 'p1' }, { deviceId: 'peer2' }];
    expect(toggleParticipant(list, 'd1')).toEqual([{ deviceId: 'peer2' }]);
    expect(toggleParticipant(list, 'p1')).toEqual([{ deviceId: 'peer2' }]);
    expect(toggleParticipant(list, 'dev2', { peerId: 'peer2' })).toEqual([list[0]]);
    const added = toggleParticipant(list, 'd3', { name: 'New', hue: 5 });
    expect(added).toHaveLength(3);
    expect(added[2]).toMatchObject({ deviceId: 'd3', profileId: 'd3', name: 'New', hue: 5 });
  });

  it('moves within range and ignores out-of-range indexes', () => {
    const list = [{ deviceId: 'a' }, { deviceId: 'b' }, { deviceId: 'c' }];
    expect(moveParticipant(list, 0, 2).map((p) => p.deviceId)).toEqual(['b', 'c', 'a']);
    expect(moveParticipant(list, 5, 0)).toBe(list);
  });
});

describe('buildSelectableProfiles', () => {
  it('lists the host profiles and the connected phones (device id preferred)', () => {
    const result = buildSelectableProfiles(
      [{ id: 'prof-1', name: 'Anna', hue: 40 }],
      [
        { peerId: 'peer-1', deviceId: 'dev-1', name: 'Phone 1', hue: 100 },
        { peerId: 'peer-2', name: 'Phone 2' },
      ],
    );
    expect(result).toEqual([
      { id: 'prof-1', name: 'Anna', hue: 40 },
      { id: 'dev-1', peerId: 'peer-1', name: 'Phone 1', hue: 100, isRemote: true },
      { id: 'peer-2', peerId: 'peer-2', name: 'Phone 2', hue: 0, isRemote: true },
    ]);
  });
});
