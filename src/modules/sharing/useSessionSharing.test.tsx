import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@capacitor/core', async (original) => {
  const core = await original<typeof import('@capacitor/core')>();
  return { ...core, Capacitor: { ...core.Capacitor, isNativePlatform: () => true } };
});

import { PUBLIC_APP_URL } from '../../lib/publicAppUrl';
import { useSessionSharing } from './useSessionSharing';

describe('session link made in the Android app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the hosted app, not the localhost of the app', () => {
    vi.stubGlobal('window', { location: { origin: 'https://localhost', pathname: '/' } });
    const game = { id: 'g1', players: [{ id: 'p1', name: 'Anna' }] };
    let link = '';
    const Probe = () => {
      const { buildPlayerLink } = useSessionSharing({
        game,
        basePath: '/games/kniffel',
        buildSnapshot: (players) => ({ game: { ...game, players } }),
        updateGameDetails: () => Promise.resolve({ game }),
        publishSync: () => undefined,
      });
      link = buildPlayerLink('p1');
      return null;
    };
    renderToStaticMarkup(<Probe />);
    expect(link.startsWith(`${PUBLIC_APP_URL}/#/games/kniffel`)).toBe(true);
  });
});
