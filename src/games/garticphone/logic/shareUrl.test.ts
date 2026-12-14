import { describe, expect, it } from 'vitest';
import { buildShareUrl } from './shareUrl';

describe('buildShareUrl', () => {
  it('uses the origin of the page, with and without a port', () => {
    expect(buildShareUrl({ origin: 'http://localhost:5173', pathname: '/' }, 'ABC123', '')).toBe(
      'http://localhost:5173/#/party?room=ABC123',
    );
    expect(buildShareUrl({ origin: 'https://app.example', pathname: '/' }, 'ABC123', '')).toBe(
      'https://app.example/#/party?room=ABC123',
    );
  });

  it('keeps a sub-path and appends the room key parameter', () => {
    expect(
      buildShareUrl(
        { origin: 'https://user.github.io', pathname: '/LocalGameGalaxy/' },
        'ABC123',
        '&key=abc',
      ),
    ).toBe('https://user.github.io/LocalGameGalaxy/#/party?room=ABC123&key=abc');
  });
});
