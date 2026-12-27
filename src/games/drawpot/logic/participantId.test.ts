/** Own ids on a full storage (#2216); the rules on the page: `DrawPotParticipant.identity.test.tsx`. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let disk: Map<string, string>;
let full: boolean;

/** The module as after a reload: what the storage kept only in memory is gone. */
async function reload() {
  vi.resetModules();
  return import('./participantId');
}

beforeEach(() => {
  disk = new Map();
  full = false;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => disk.get(k) ?? null,
    // full: only a value no longer than the stored one still fits
    setItem: (k: string, v: string) => {
      if (full && v.length > (disk.get(k) ?? '').length) throw new Error('quota');
      disk.set(k, v);
    },
    removeItem: (k: string) => void disk.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

it.each([0, 1])(
  'draws under an id that survives a reload when the storage is full (%i own ids stored)',
  async (stored) => {
    disk.set('lgg_device_id', 'dev_known');
    let ids = await reload();
    const other = stored ? ids.ownParticipantId('potTwo', undefined) : '';
    full = true;
    ids.ownParticipantId('potOne', undefined);
    const drawnWith = ids.participantIdFor('potOne', undefined);

    ids = await reload();
    expect(ids.participantIdFor('potOne', undefined)).toBe(drawnWith);
    if (stored) expect(ids.participantIdFor('potTwo', undefined)).toBe(other);
  },
);

it('keeps one id for the session when nothing at all can be stored', async () => {
  full = true;
  const ids = await reload();
  const id = ids.participantIdFor('potOne', undefined);
  expect(ids.ownParticipantId('potOne', undefined)).toBe(id);
  expect(ids.participantIdFor('potOne', undefined)).toBe(id);
});
