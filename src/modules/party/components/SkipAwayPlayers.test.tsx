import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { universalPartyManager } from '../logic/universalPartyManager';
import { LISTEN_FIRST_MS, SkipAwayPlayers } from './SkipAwayPlayers';

const health = vi.hoisted(() => ({ after: 0 }));
vi.mock('../hooks/usePartyRoomHealth', () => ({
  usePartyRoomHealth: () => ({ now: Date.now() + health.after }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { name?: string }) => `${key}${o?.name ? ` ${o.name}` : ''}`,
  }),
}));

const players = [
  { id: 'a', name: 'Anna' },
  { id: 'b', name: 'Ben' },
];
const render = () =>
  renderToStaticMarkup(
    <SkipAwayPlayers roomId="ROOM" players={players} step="1" onSkip={() => {}} />,
  );

describe('SkipAwayPlayers', () => {
  afterEach(() => vi.restoreAllMocks());

  it('offers to skip only the players who are away', () => {
    vi.spyOn(universalPartyManager, 'isPresent').mockImplementation((id) => id === 'b');
    health.after = LISTEN_FIRST_MS + 1000;
    expect(render()).toContain('party.away.skip Anna');
    expect(render()).not.toContain('party.away.skip Ben');
  });

  it('listens a while before calling anyone away', () => {
    vi.spyOn(universalPartyManager, 'isPresent').mockReturnValue(false);
    health.after = 1000;
    expect(render()).toBe('');
  });
});
