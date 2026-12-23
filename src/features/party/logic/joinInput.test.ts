import { describe, expect, it } from 'vitest';
import { buildPartyShareUrl } from '../../../modules/party';
import { readJoinInput } from './joinInput';

const KEY = 'a-_9'.repeat(10) + 'xyz';
const share = (over: Partial<Parameters<typeof buildPartyShareUrl>[0]> = {}) =>
  buildPartyShareUrl({
    origin: 'https://games.example',
    pathname: '/party',
    roomId: 'IZR1MS',
    roomKey: KEY,
    ...over,
  });
const TARGET = `/party#/party?room=IZR1MS&key=${KEY}`;

describe('readJoinInput (#1284)', () => {
  it('opens an invite link here, whatever address and page it was shared from', () => {
    const invite = { kind: 'invite', target: TARGET, roomId: 'IZR1MS', roomKey: KEY };
    expect(readJoinInput(share())).toEqual(invite);
    expect(readJoinInput(share({ pathname: '/' }))).toEqual(invite);
    expect(readJoinInput(share({ origin: 'http://192.168.0.5:4173' }))).toEqual(invite);
    expect(readJoinInput(share({ pathname: '/games/melodiq' }))).toEqual(invite);
    expect(readJoinInput(`  Come and play:\n${share()}\n`)).toEqual(invite);
  });

  it('keeps the connection data of the link', () => {
    const result = readJoinInput(
      `${share({ relayUrl: 'https://relay.example' })}&o=ab12.x-_Y&wd=1.a`,
    );
    const { target } = result as { target: string };
    const params = new URLSearchParams(target.slice(target.indexOf('?')));
    expect(Object.fromEntries(params)).toEqual({
      room: 'IZR1MS',
      key: KEY,
      gameRelay: 'https://relay.example',
      o: 'ab12.x-_Y',
      wd: '1.a',
    });
  });

  it('knows a code, or a link without a usable key, as not enough', () => {
    for (const text of ['IZR1MS', ' izr 1ms ', 'GAMENIGHT', share({ roomKey: null })]) {
      expect(readJoinInput(text), text).toEqual({ kind: 'code' });
    }
    expect(readJoinInput('https://games.example/party?room=IZR1MS&key=short').kind).toBe('code');
  });

  it('takes nothing else for an invitation', () => {
    const others = [
      '',
      'I',
      'https',
      'https://',
      'https://example.org/menu',
      `https://games.example/games/knister?room=IZR1MS#key=${KEY}`,
      `https://games.example/party#/party?key=${KEY}`,
      `javascript:alert(1)//party?room=IZR1MS&key=${KEY}`,
      'nxa1.abc.def',
    ];
    for (const text of others) expect(readJoinInput(text), text).toEqual({ kind: 'other' });
  });
});
