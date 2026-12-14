import { describe, expect, it } from 'vitest';
import { can, type RoleAction } from './permissions';

const ROLES = ['admin', 'queue_manager', 'queue_contributor', 'guest', 'bogus', undefined] as const;

/** The matrix as it was before the single rule set existed; one row per role. */
const MATRIX: Record<RoleAction, readonly (typeof ROLES)[number][]> = {
  request_song: ['admin', 'queue_manager', 'queue_contributor', 'bogus', undefined],
  manage_queue: ['admin', 'queue_manager'],
  force_play: ['admin', 'queue_manager'],
  download: ['admin', 'queue_manager'],
  control_playback: ['admin', 'queue_manager'],
  end_session: ['admin'],
  edit_host_settings: ['admin'],
  manage_songs: ['admin'],
};

describe('can', () => {
  for (const [action, allowed] of Object.entries(MATRIX) as [RoleAction, string[]][]) {
    for (const role of ROLES) {
      it(`${action}: ${String(role)} -> ${allowed.includes(role as string)}`, () => {
        expect(can(role, action)).toBe(allowed.includes(role as string));
      });
    }
  }
});
