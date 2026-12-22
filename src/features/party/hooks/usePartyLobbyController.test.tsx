import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', async (original) => {
  const core = await original<typeof import('@capacitor/core')>();
  return { ...core, Capacitor: { ...core.Capacitor, isNativePlatform: () => native.value } };
});

import { PUBLIC_APP_URL } from '../../../lib/publicAppUrl';
import { usePartyLobbyController } from './usePartyLobbyController';

/** The invite link of a lobby on a page of `origin`. */
function inviteLink(origin: string): string {
  vi.stubGlobal('window', {
    location: { origin, pathname: '/', search: '', hash: '#/party', href: `${origin}/#/party` },
    history: { state: null, replaceState: () => undefined },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  let link = '';
  const Probe = () => {
    link = usePartyLobbyController('ROOM1').shareUrl;
    return null;
  };
  renderToStaticMarkup(
    <MemoryRouter>
      <Probe />
    </MemoryRouter>,
  );
  return link;
}

describe('party invite link', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the page itself in a browser', () => {
    native.value = false;
    expect(inviteLink('http://192.168.1.5:5173')).toMatch(
      /^http:\/\/192\.168\.1\.5:5173\/#\/party\?room=ROOM1/,
    );
  });

  it('names the hosted app when made in the Android app', () => {
    native.value = true;
    const link = inviteLink('https://localhost');
    expect(link.startsWith(`${PUBLIC_APP_URL}/#/party?room=ROOM1`)).toBe(true);
  });
});
