import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DAY = 24 * 60 * 60 * 1000;
const anna = { gameId: 'game', turn: '1:cat', playerId: 'anna' };

let drafts: typeof import('./drawingDrafts');
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules(); // the module keeps its open database
  drafts = await import('./drawingDrafts');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('drawing drafts (#2199)', () => {
  it('belong to one turn of one player in one game', async () => {
    await drafts.saveDrawingDraft(anna, 'a cat');
    expect(await drafts.loadDrawingDraft(anna)).toBe('a cat');
    expect(await drafts.loadDrawingDraft({ ...anna, playerId: 'ben' })).toBeNull();
    expect(await drafts.loadDrawingDraft({ ...anna, turn: '3:dog' })).toBeNull();
    expect(await drafts.loadDrawingDraft({ ...anna, gameId: 'other' })).toBeNull();
  });

  it('are removed for their own turn only', async () => {
    await drafts.saveDrawingDraft(anna, 'a cat');
    await drafts.removeDrawingDraft({ ...anna, turn: '3:dog' });
    expect(await drafts.loadDrawingDraft(anna)).toBe('a cat');
    await drafts.removeDrawingDraft(anna);
    expect(await drafts.loadDrawingDraft(anna)).toBeNull();
  });

  it('go with their game, not with one whose id starts the same', async () => {
    const others = { ...anna, gameId: 'game-2' };
    for (const key of [anna, { ...anna, playerId: 'ben' }, others]) {
      await drafts.saveDrawingDraft(key, 'a cat');
    }
    await drafts.removeDrawingDraftsOfGame('game');
    expect(await drafts.loadDrawingDraft(anna)).toBeNull();
    expect(await drafts.loadDrawingDraft({ ...anna, playerId: 'ben' })).toBeNull();
    expect(await drafts.loadDrawingDraft(others)).toBe('a cat');
  });

  it('are dropped after 60 days', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now - 61 * DAY);
    await drafts.saveDrawingDraft(anna, 'a cat');
    clock.mockReturnValue(now - 59 * DAY);
    await drafts.saveDrawingDraft({ ...anna, playerId: 'ben' }, 'a dog');
    clock.mockReturnValue(now);
    expect(await drafts.loadDrawingDraft({ ...anna, playerId: 'ben' })).toBe('a dog');
    expect(await drafts.loadDrawingDraft(anna)).toBeNull();
  });

  it('are no error where IndexedDB does not work', async () => {
    vi.stubGlobal('indexedDB', undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await drafts.saveDrawingDraft(anna, 'a cat');
    expect(await drafts.loadDrawingDraft(anna)).toBeNull();
  });
});
