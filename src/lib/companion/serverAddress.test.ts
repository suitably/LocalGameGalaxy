import { describe, expect, it } from 'vitest';
import { parseServerInput, serverHost } from './serverAddress';

describe('parseServerInput', () => {
  it.each([
    ['192.168.1.20:3000', 'http://192.168.1.20:3000'],
    [' http://192.168.1.20:3000/ ', 'http://192.168.1.20:3000'],
    ['nas:3000', 'http://nas:3000'],
    ['nas.local', 'http://nas.local'],
    ['localhost:3000', 'http://localhost:3000'],
    ['songs.example.com', 'https://songs.example.com'],
    ['https://example.com/nexumia/', 'https://example.com/nexumia'],
  ])('reads the address %s', (text, url) => {
    expect(parseServerInput(text)).toEqual({ kind: 'address', url });
  });

  it('takes the token out of an address', () => {
    expect(parseServerInput('192.168.1.20:3000/?token=abc')).toEqual({
      kind: 'address',
      url: 'http://192.168.1.20:3000',
      token: 'abc',
    });
  });

  it.each([
    ['a connection link', '#'],
    ['one from before #1586', '?'],
  ])('reads server and token of %s', (_, mark) => {
    const link = `https://games.example/${mark}serverUrl=http%3A%2F%2F192.168.1.20%3A3000&token=abc`;
    expect(parseServerInput(link)).toEqual({
      kind: 'address',
      url: 'http://192.168.1.20:3000',
      token: 'abc',
    });
  });

  it('reads the pairing link the server prints', () => {
    const link =
      'https://games.example/settings/connectivity?pair=http%3A%2F%2F192.168.1.20%3A3000&code=XY';
    expect(parseServerInput(link)).toEqual({
      kind: 'pairing',
      request: { serverUrl: 'http://192.168.1.20:3000', code: 'XY' },
    });
  });

  it.each(['', 'not an address', 'ftp://nas', 'http://user:pw@nas'])('refuses "%s"', (text) => {
    expect(parseServerInput(text)).toEqual({ kind: 'invalid' });
  });
});

it('serverHost names the server without protocol and port', () => {
  expect(serverHost('http://192.168.1.20:3000')).toBe('192.168.1.20');
  expect(serverHost('nonsense')).toBe('nonsense');
});
