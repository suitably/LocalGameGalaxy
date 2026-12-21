import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => new Map<string, string>());

vi.mock('../../../lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/storage')>()),
  storage: {
    get: (key: string, fallback = '') => stored.get(key) ?? fallback,
    getJson: (key: string, fallback: unknown) =>
      stored.has(key) ? JSON.parse(stored.get(key)!) : fallback,
    getValidated: (key: string, guard: (v: unknown) => boolean, fallback: unknown) => {
      const value = stored.has(key) ? JSON.parse(stored.get(key)!) : undefined;
      return guard(value) ? value : fallback;
    },
    setJson: (key: string, value: unknown) => stored.set(key, JSON.stringify(value)),
    remove: (key: string) => stored.delete(key),
  },
}));

import { STORAGE_KEYS } from '../../../lib/storage';
import { INITIAL_STATE } from '../logic/types';
import { WerewolfGameProvider } from './WerewolfGameContext';
import { useWerewolfGame } from './werewolfGameContextCore';

const Probe = () => {
  const { isInitialized, showContinueDialog, savedGameInfo } = useWerewolfGame();
  return (
    <i
      data-initialized={String(isInitialized)}
      data-continue={String(showContinueDialog)}
      data-round={String(savedGameInfo?.round ?? 'none')}
    />
  );
};

const firstRender = () =>
  renderToString(
    <WerewolfGameProvider>
      <Probe />
    </WerewolfGameProvider>,
  );

describe('WerewolfGameProvider first render', () => {
  beforeEach(() => stored.clear());

  it('is initialised at once when no game is saved', () => {
    const html = firstRender();
    expect(html).toContain('data-initialized="true"');
    expect(html).toContain('data-continue="false"');
    expect(html).toContain('data-round="none"');
  });

  it('asks to continue a saved game before it initialises', () => {
    stored.set(
      STORAGE_KEYS.WEREWOLF_STATE,
      JSON.stringify({
        state: { ...INITIAL_STATE, phase: 'NIGHT', round: 3 },
        savedAt: '2026-01-02T03:04:05.000Z',
      }),
    );
    const html = firstRender();
    expect(html).toContain('data-initialized="false"');
    expect(html).toContain('data-continue="true"');
    expect(html).toContain('data-round="3"');
  });
});
