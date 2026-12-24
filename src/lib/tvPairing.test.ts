import { describe, expect, it } from 'vitest';
import {
  acceptScreenRoute,
  answerOpenMessage,
  formatPairingCode,
  generatePairingCode,
  normalizePairingCode,
  PAIRING_CODE_ALPHABET,
  PAIRING_CODE_LENGTH,
  pairingQrText,
  pairingRoomId,
  parsePairingInput,
  readResultMessage,
} from './tvPairing';

describe('generatePairingCode', () => {
  it('builds a code of the alphabet from the random values', () => {
    const code = generatePairingCode((n) =>
      Array.from({ length: n }, (_, i) => i + PAIRING_CODE_ALPHABET.length),
    );
    expect(code).toBe(PAIRING_CODE_ALPHABET.slice(0, PAIRING_CODE_LENGTH));
  });

  it('uses the crypto source by default', () => {
    const code = generatePairingCode();
    expect(normalizePairingCode(code)).toBe(code);
  });
});

describe('codes as typed and scanned', () => {
  it('formats a code in two halves', () => {
    expect(formatPairingCode('ABCDEF')).toBe('ABC-DEF');
  });

  it('accepts lower case, spaces and dashes', () => {
    expect(normalizePairingCode(' abc-d ef ')).toBe('ABCDEF');
  });

  it('rejects wrong lengths and look-alike characters', () => {
    expect(normalizePairingCode('ABCDE')).toBeNull();
    expect(normalizePairingCode('ABCDEFG')).toBeNull();
    expect(normalizePairingCode('ABCDE0')).toBeNull();
    expect(normalizePairingCode('ABCDEI')).toBeNull();
  });

  it('reads the QR text and a plain code', () => {
    expect(parsePairingInput(pairingQrText('ABC234'))).toBe('ABC234');
    expect(parsePairingInput('NEXUMIA-TV:abc234')).toBe('ABC234');
    expect(parsePairingInput('abc-234')).toBe('ABC234');
    expect(parsePairingInput('https://example.com/?code=ABC234')).toBeNull();
  });

  it('derives one room per code', () => {
    expect(pairingRoomId('ABC234')).toBe('nexumia-tv-pair-ABC234');
  });
});

describe('acceptScreenRoute', () => {
  it('accepts read-only game screens', () => {
    expect(acceptScreenRoute('/games/tabletop?room=AB&gameId=x&role=screen')).toBe(
      '/games/tabletop?room=AB&gameId=x&role=screen',
    );
    expect(
      acceptScreenRoute('/games/melodiq/tv?role=screen&party=P1&tracker=wss%3A%2F%2Ft.example'),
    ).toBe('/games/melodiq/tv?role=screen&party=P1&tracker=wss%3A%2F%2Ft.example');
  });

  it('keeps the fragment, but reads the role only from the query', () => {
    expect(acceptScreenRoute('/games/melodiq/tv?role=screen&party=P1#?pass=x')).toBe(
      '/games/melodiq/tv?role=screen&party=P1#?pass=x',
    );
    expect(acceptScreenRoute('/games/melodiq/tv?party=P1#?role=screen')).toBeNull();
  });

  it('rejects other roles, paths and origins', () => {
    expect(acceptScreenRoute('/games/tabletop?room=AB&role=tv')).toBeNull();
    expect(acceptScreenRoute('/settings?role=screen')).toBeNull();
    expect(acceptScreenRoute('//evil.example/games/x?role=screen')).toBeNull();
    expect(acceptScreenRoute('https://evil.example/games/x?role=screen')).toBeNull();
    expect(acceptScreenRoute('/games/../settings?role=screen')).toBeNull();
    expect(acceptScreenRoute(42)).toBeNull();
  });
});

describe('wire messages', () => {
  it('opens a screen route and refuses any other route', () => {
    expect(answerOpenMessage({ type: 'tvpair.open', route: '/games/a?role=screen' })).toEqual({
      answer: { type: 'tvpair.opened' },
      route: '/games/a?role=screen',
    });
    expect(answerOpenMessage({ type: 'tvpair.open', route: '/settings' })).toEqual({
      answer: { type: 'tvpair.rejected' },
      route: null,
    });
  });

  it('ignores other messages', () => {
    expect(answerOpenMessage({ type: 'identify' })).toBeNull();
    expect(answerOpenMessage(null)).toBeNull();
  });

  it('reads the answer of the TV', () => {
    expect(readResultMessage({ type: 'tvpair.opened' })).toEqual({ opened: true });
    expect(readResultMessage({ type: 'tvpair.rejected' })).toEqual({ opened: false });
    expect(readResultMessage({ type: 'pong' })).toBeNull();
    expect(readResultMessage('x')).toBeNull();
  });
});
