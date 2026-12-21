import { describe, expect, it } from 'vitest';
import { moveParticipant } from './queueParticipantUtils';
import type { MelodiqParticipant } from '../types';

const p = (id: string) => ({ profileId: id, deviceId: id }) as MelodiqParticipant;

describe('moveParticipant audit', () => {
  it('negative indexes change nothing', () => {
    const list = [p('a'), p('b'), p('c')];
    expect(moveParticipant(list, -1, 0)).toBe(list);
    expect(moveParticipant(list, 0, -1)).toBe(list);
  });
});
