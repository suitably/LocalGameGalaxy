import { describe, expect, it } from 'vitest';
import { hashRouteTarget } from './hashRoute';

const known = (path: string) => ['/party', '/games/melodiq'].includes(path);
const at = (pathname: string, hash: string, search = '') =>
  hashRouteTarget({ pathname, search, hash }, known);

describe('hashRouteTarget', () => {
  it('opens the page a link at the site root names, parameters and key stay in the fragment', () => {
    const hash = '#/party?room=ABC123&key=k&wd=192.168.1.20:47800:h';
    expect(at('/', hash)).toEqual({ pathname: '/party', search: '', hash });
  });

  it('keeps the page query', () => {
    expect(at('/', '#/games/melodiq?x=1', '?utm_source=share')).toEqual({
      pathname: '/games/melodiq',
      search: '?utm_source=share',
      hash: '#/games/melodiq?x=1',
    });
  });

  it('leaves a page that is already open alone', () => {
    expect(at('/party', '#/party?room=ABC123')).toBeNull();
    expect(at('/games/melodiq', '#/party?room=ABC123')).toBeNull();
  });

  it('stays on the hub for an unknown page or a plain fragment', () => {
    expect(at('/', '')).toBeNull();
    expect(at('/', '#/')).toBeNull();
    expect(at('/', '#/nope?room=A')).toBeNull();
    expect(at('/', '#key=abc')).toBeNull();
    expect(at('/', '#//evil.example/party')).toBeNull();
  });
});
