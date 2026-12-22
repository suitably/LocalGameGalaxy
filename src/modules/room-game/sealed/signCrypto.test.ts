import { describe, expect, it } from 'vitest';
import { generateSealKeyPair, packPublicKey } from './sealCrypto';
import {
  canonicalJson,
  generateSignKeyPair,
  hasProof,
  importSignKeyPair,
  nextCount,
  openProof,
  signMessage,
} from './signCrypto';

async function device() {
  const { publicKey, privateKey } = await generateSignKeyPair();
  const seal = await packPublicKey((await generateSealKeyPair()).publicKey);
  return { privateKey, identity: { seal, sign: await packPublicKey(publicKey) } };
}
const message = { roomId: 'R', players: [{ id: 'a', name: 'Ärö', slot: undefined }], at: 1 };

describe('signed room messages (ADR-0017)', () => {
  it('names its sender, also after the way over a broker', async () => {
    const { privateKey, identity } = await device();
    const signed = await signMessage('party', message, privateKey, {
      by: 'a',
      ...identity,
      at: 7,
    });
    expect(signed).toMatchObject(message);
    const overBroker = JSON.parse(JSON.stringify(signed)) as object;
    for (const received of [signed, overBroker])
      expect(await openProof('party', received)).toMatchObject({ by: 'a', at: 7, ...identity });
  });

  it('counts for nothing once anything in it was changed', async () => {
    const mine = await device();
    const other = await device();
    const sender = { by: 'a', ...mine.identity, at: 7 };
    const signed = await signMessage('party', message, mine.privateKey, sender);
    const { proof } = signed;
    const forged: object[] = [
      { ...signed, roomId: 'S' },
      { ...signed, extra: 1 },
      { ...signed, players: [] },
      { ...signed, proof: { ...proof, by: 'b' } },
      { ...signed, proof: { ...proof, at: 8 } },
      { ...signed, proof: { ...proof, seal: other.identity.seal } },
      { ...signed, proof: { ...proof, sign: other.identity.sign } },
      { ...signed, proof: { ...proof, sign: `${'A'.repeat(43)}.${'A'.repeat(43)}` } },
      { ...signed, proof: { ...proof, sig: 'A'.repeat(86) } },
      { ...signed, proof: { ...proof, sig: 'short' } },
      { ...signed, proof: { ...proof, at: '7' } },
      { ...signed, proof: 'yes' },
      message,
    ];
    for (const received of forged) expect(await openProof('party', received)).toBeNull();
    // Nor in another protocol.
    expect(await openProof('tabletop', signed)).toBeNull();
    expect([hasProof(signed), hasProof(message)]).toEqual([true, false]);
  });

  it('a key kept as text in the tab signs like the original', async () => {
    const pair = await generateSignKeyPair(true);
    const copy = await importSignKeyPair(await crypto.subtle.exportKey('jwk', pair.privateKey));
    expect(copy.privateKey.extractable).toBe(false);
    const { identity } = await device();
    const sign = await packPublicKey(copy.publicKey);
    const signed = await signMessage('party', message, copy.privateKey, {
      by: 'a',
      seal: identity.seal,
      sign,
      at: 1,
    });
    expect(await openProof('party', signed)).toMatchObject({ sign });
  });

  it('writes the same text for the same content', () => {
    const a = { b: [1, undefined, null], a: { y: 'ü', x: undefined }, __proto__x: true };
    expect(canonicalJson(a)).toBe('{"__proto__x":true,"a":{"y":"ü"},"b":[1,null,null]}');
    expect(canonicalJson(JSON.parse(JSON.stringify(a)))).toBe(canonicalJson(a));
    expect(canonicalJson({ n: NaN, t: 0.1 })).toBe('{"n":null,"t":0.1}');
  });

  it('counts on when the clock stands or goes back', () => {
    expect([nextCount(0, 100), nextCount(100, 100), nextCount(100, 50)]).toEqual([100, 101, 101]);
  });
});
