import { afterEach, describe, expect, it, vi } from 'vitest';
import { hostedApiOrigin, isWorkerHost } from './hostedApi';
import { PUBLIC_APP_URL } from './publicAppUrl';

afterEach(() => vi.unstubAllGlobals());

describe('hostedApiOrigin', () => {
  it('recognises the worker hosts', () => {
    expect(isWorkerHost('games.nexumia.de')).toBe(true);
    expect(isWorkerHost('x.workers.dev')).toBe(true);
    expect(isWorkerHost('localhost')).toBe(false);
  });

  it('prefers an override, without trailing slashes', () => {
    expect(hostedApiOrigin('https://api.example.com//')).toBe('https://api.example.com');
  });

  it('uses the own origin on a worker host over https', () => {
    vi.stubGlobal('window', {
      location: {
        protocol: 'https:',
        hostname: 'games.nexumia.de',
        origin: 'https://games.nexumia.de',
      },
    });
    expect(hostedApiOrigin()).toBe('https://games.nexumia.de');
  });

  it('falls back to the public site elsewhere (dev, app, self-hosted)', () => {
    vi.stubGlobal('window', {
      location: { protocol: 'http:', hostname: 'localhost', origin: 'http://localhost:5173' },
    });
    expect(hostedApiOrigin()).toBe(PUBLIC_APP_URL);
  });
});
