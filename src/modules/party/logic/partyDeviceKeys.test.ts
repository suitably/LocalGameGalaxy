import { afterEach, describe, expect, it } from 'vitest';
import { MAX_REFUSED, partyDeviceKeys } from './partyDeviceKeys';

const key = (c: string) => `${c.repeat(43)}.${c.repeat(43)}`;

afterEach(() => {
  partyDeviceKeys.forget('R');
  partyDeviceKeys.forgetMembers('R');
});

describe('which device is which player', () => {
  it('keeps the first key, and a second one changes nothing until somebody decides', () => {
    expect(partyDeviceKeys.learn('R', 'a', key('a'))).toBe(true);
    expect(partyDeviceKeys.learn('R', 'a', key('x'))).toBe(true);
    expect(partyDeviceKeys.keyOf('R', 'a')).toBe(key('a'));
    expect(partyDeviceKeys.rivalOf('R', 'a')).toBe(key('x'));
    // The same again is no news.
    expect(partyDeviceKeys.learn('R', 'a', key('x'))).toBe(false);
    partyDeviceKeys.trust('R', 'a', key('x'));
    expect(partyDeviceKeys.keyOf('R', 'a')).toBe(key('x'));
    expect(partyDeviceKeys.rivalOf('R', 'a')).toBeUndefined();
  });

  it('does not ask again about a key that was turned down', () => {
    partyDeviceKeys.learn('R', 'a', key('a'));
    partyDeviceKeys.learn('R', 'a', key('x'));
    partyDeviceKeys.refuse('R', 'a', key('x'));
    expect(partyDeviceKeys.rivalOf('R', 'a')).toBeUndefined();
    expect(partyDeviceKeys.learn('R', 'a', key('x'))).toBe(false);
    expect(partyDeviceKeys.learn('R', 'a', key('y'))).toBe(true);
    // Turning the shown one down does not touch a newer one.
    partyDeviceKeys.refuse('R', 'a', key('z'));
    expect(partyDeviceKeys.rivalOf('R', 'a')).toBe(key('y'));
  });

  it('ignores what is no key, and ids that are names of object members', () => {
    expect(partyDeviceKeys.learn('R', 'a', 'nonsense')).toBe(false);
    expect(partyDeviceKeys.keyOf('R', 'constructor')).toBeUndefined();
    expect(partyDeviceKeys.learn('R', 'constructor', key('c'))).toBe(true);
    expect(partyDeviceKeys.keyOf('R', 'constructor')).toBe(key('c'));
  });

  it('a Stammtisch knows its members on another day; another room starts anew', () => {
    partyDeviceKeys.learn('R', 'me', key('m'), { lasting: false });
    partyDeviceKeys.learn('R', 'a', key('a'));
    partyDeviceKeys.forget('R');
    expect(partyDeviceKeys.keyOf('R', 'a')).toBeUndefined();

    partyDeviceKeys.learn('R', 'me', key('m'), { lasting: false });
    partyDeviceKeys.learn('R', 'a', key('a'));
    partyDeviceKeys.keepMembers('R', 'me');
    partyDeviceKeys.learn('R', 'b', key('b'));
    partyDeviceKeys.forget('R'); // the evening ends
    expect(partyDeviceKeys.all('R')).toEqual({ a: key('a'), b: key('b') });
    partyDeviceKeys.learn('R', 'a', key('x'));
    expect(partyDeviceKeys.keyOf('R', 'a')).toBe(key('a'));
    // Allowed once, the new device is the member on later days too.
    partyDeviceKeys.trust('R', 'a', key('x'));
    partyDeviceKeys.forget('R');
    expect(partyDeviceKeys.keyOf('R', 'a')).toBe(key('x'));
    // A removed member is met anew.
    partyDeviceKeys.forgetPlayer('R', 'a');
    partyDeviceKeys.forget('R');
    expect(partyDeviceKeys.all('R')).toEqual({ b: key('b') });
  });

  it('keeps the open question, and stops asking after some refusals', () => {
    partyDeviceKeys.learn('R', 'a', key('a'));
    const asked = [...'bcdefghij'].filter((c) => {
      partyDeviceKeys.learn('R', 'a', key(c));
      // Another one while the first is open changes nothing.
      expect(partyDeviceKeys.learn('R', 'a', key('z'))).toBe(false);
      const isOpen = partyDeviceKeys.rivalOf('R', 'a') === key(c);
      partyDeviceKeys.refuse('R', 'a', key(c));
      return isOpen;
    });
    expect(asked).toHaveLength(MAX_REFUSED);
    expect(partyDeviceKeys.keyOf('R', 'a')).toBe(key('a'));
    partyDeviceKeys.forgetPlayer('R', 'a');
    expect(partyDeviceKeys.learn('R', 'a', key('z'))).toBe(true);
    expect(partyDeviceKeys.keyOf('R', 'a')).toBe(key('z'));
  });
});

describe('the signing key of a device (ADR-0017)', () => {
  const ids = (seal: string, sign: string) => ({ seal: key(seal), sign: key(sign) });
  const meet = (seal: string, sign: string) => partyDeviceKeys.meet('R', 'a', ids(seal, sign));

  it('is learned with the device on first contact; another device is asked about', () => {
    expect(meet('a', '1')).toEqual({ sender: 'known', news: true });
    expect(meet('a', '1')).toEqual({ sender: 'known', news: false });
    expect(meet('x', '2')).toEqual({ sender: 'foreign', news: true });
    expect(partyDeviceKeys.rivalOf('R', 'a')).toBe(key('x'));
    expect(meet('a', '1').sender).toBe('known');
  });

  it('a second device is not noted when nobody has to be asked', () => {
    meet('a', '1');
    const met = partyDeviceKeys.meet('R', 'a', ids('x', '2'), { asks: false });
    expect(met).toEqual({ sender: 'foreign', news: false });
    expect(partyDeviceKeys.rivalOf('R', 'a')).toBeUndefined();
  });

  it('put next to a known device key by somebody else it does not count', () => {
    meet('a', '1');
    expect(meet('a', '2')).toEqual({ sender: 'unproven', news: false });
    expect(meet('a', '1').sender).toBe('known');
  });

  it('is the one the device last vouched for; an old box changes nothing', () => {
    // Heard by a game or saved before the signing keys existed: only the device key is known.
    partyDeviceKeys.learn('R', 'a', key('a'));
    expect(meet('a', '1').sender).toBe('unproven');
    expect(partyDeviceKeys.proveSigning('R', 'a', { sign: key('1'), at: 5 })).toBe(true);
    expect(meet('a', '1').sender).toBe('known');
    expect(partyDeviceKeys.proveSigning('R', 'a', { sign: key('2'), at: 9 })).toBe(true);
    expect(partyDeviceKeys.proveSigning('R', 'a', { sign: key('1'), at: 5 })).toBe(false);
    expect(partyDeviceKeys.proveSigning('R', 'a', { sign: 'nonsense', at: 10 })).toBe(false);
    expect(partyDeviceKeys.proveSigning('R', 'stranger', { sign: key('1'), at: 5 })).toBe(false);
    expect(meet('a', '2').sender).toBe('known');
  });

  it('is kept for Stammtisch members and goes with the device', () => {
    meet('a', '1');
    partyDeviceKeys.keepMembers('R', 'me');
    partyDeviceKeys.proveSigning('R', 'a', { sign: key('2'), at: 9 });
    partyDeviceKeys.forget('R'); // the evening ends
    expect(meet('a', '2').sender).toBe('known');
    expect(meet('a', '1').sender).toBe('unproven');
    // The new device the user let in vouches for its own key.
    partyDeviceKeys.trust('R', 'a', key('x'));
    partyDeviceKeys.forget('R');
    expect(meet('x', '2').sender).toBe('unproven');
    partyDeviceKeys.proveSigning('R', 'a', { sign: key('3'), at: 1 });
    expect(meet('x', '3').sender).toBe('known');
    // Removed, the player is met anew.
    partyDeviceKeys.forgetPlayer('R', 'a');
    expect(meet('b', '4').sender).toBe('known');
  });
});
