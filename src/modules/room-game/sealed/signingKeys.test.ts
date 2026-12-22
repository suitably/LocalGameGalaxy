import { describe, expect, it } from 'vitest';
import { generateSealKeyPair } from './sealCrypto';
import { SigningKeys } from './signingKeys';

const NOW = 1_000_000;
async function device(id: string, pair?: CryptoKeyPair) {
  const keyPair = pair ?? (await generateSealKeyPair());
  const page = new SigningKeys(id, 'party_R', Promise.resolve(keyPair));
  return { page, keyPair, identity: (await page.signer)!.identity };
}

describe('the device key vouches for a signing key', () => {
  it('question and answer make it count, with the counters', async () => {
    const [anna, ben] = [await device('anna'), await device('ben')];
    const question = (await anna.page.ask('ben', ben.identity, NOW))!;
    expect(anna.page.isVouched('ben', ben.identity)).toBe(false);
    const answer = (await ben.page.answer(question, { ping: 7 }, NOW))!;
    const vouched = (await anna.page.accept(answer))!;
    expect(vouched).toEqual({ id: 'ben', identity: ben.identity, last: { ping: 7 } });
    expect(anna.page.isVouched('ben', ben.identity)).toBe(true);
    // Nobody else gets it, and no other key of that device.
    expect(anna.page.isVouched('cleo', ben.identity)).toBe(false);
    expect(anna.page.isVouched('ben', { ...ben.identity, sign: anna.identity.sign })).toBe(false);
    // The question is used up.
    expect(await anna.page.accept(answer)).toBeNull();
  });

  it('nobody can vouch for themselves with the device key of another', async () => {
    const [anna, ben, mallory] = [
      await device('anna'),
      await device('ben'),
      await device('mallory'),
    ];
    // Mallory pinged as Ben, with Ben's public device key and a signing key of their own.
    const asBen = new SigningKeys('ben', 'party_R', Promise.resolve(mallory.keyPair));
    const { sign } = (await asBen.signer)!.identity;
    const question = (await anna.page.ask('ben', { ...ben.identity, sign }, NOW))!;
    // Ben does not vouch for it, and Mallory cannot make a box with Ben's key.
    expect(await ben.page.answer(question, {}, NOW)).toBeNull();
    const forged = (await asBen.answer(question, {}, NOW))!;
    expect(forged).toMatchObject({ from: 'ben', to: 'anna' });
    expect(await anna.page.accept(forged)).toBeNull();
  });

  it('a recorded answer is worth nothing: not for a new page, a room or another player', async () => {
    const [anna, ben, cleo] = [await device('anna'), await device('ben'), await device('cleo')];
    const question = (await anna.page.ask('ben', ben.identity, NOW))!;
    const recorded = (await ben.page.answer(question, {}, NOW))!;
    const reloaded = await device('anna', anna.keyPair);
    const next = (await reloaded.page.ask('ben', ben.identity, NOW))!;
    expect(next.nonce).not.toBe(question.nonce);
    expect(await reloaded.page.accept(recorded)).toBeNull();
    expect(await reloaded.page.accept({ ...recorded, nonce: next.nonce })).toBeNull();
    expect(await cleo.page.accept({ ...recorded, to: 'cleo' })).toBeNull();
    const elsewhere = new SigningKeys('ben', 'party_S', Promise.resolve(ben.keyPair));
    const page = (await elsewhere.signer)!.identity;
    const asked = (await anna.page.ask('ben', page, NOW))!;
    expect(await anna.page.accept((await elsewhere.answer(asked, {}, NOW))!)).toBeNull();
  });

  it('each page of a device is asked on its own: after a reload, or with two open', async () => {
    const [anna, ben] = [await device('anna'), await device('ben')];
    const reloaded = await device('ben', ben.keyPair);
    expect(reloaded.identity.seal).toBe(ben.identity.seal);
    for (const { page, identity } of [ben, reloaded]) {
      expect(anna.page.isVouched('ben', identity)).toBe(false);
      const question = (await anna.page.ask('ben', identity, NOW))!;
      await anna.page.accept((await page.answer(question, {}, NOW))!);
    }
    expect(anna.page.isVouched('ben', reloaded.identity)).toBe(true);
    expect(anna.page.isVouched('ben', ben.identity)).toBe(true);
  });

  it('asks and answers again after 2 s only', async () => {
    const [anna, ben] = [await device('anna'), await device('ben')];
    const first = (await anna.page.ask('ben', ben.identity, NOW))!;
    expect(await anna.page.ask('ben', ben.identity, NOW + 1999)).toBeNull();
    expect(await anna.page.ask('ben', ben.identity, NOW + 2000)).toEqual(first);
    expect(await ben.page.answer(first, {}, NOW)).not.toBeNull();
    expect(await ben.page.answer(first, {}, NOW + 1999)).toBeNull();
    expect(await ben.page.answer(first, {}, NOW + 2000)).not.toBeNull();
  });

  it('answers only questions for itself, and nothing that is no key', async () => {
    const [anna, ben] = [await device('anna'), await device('ben')];
    const question = (await anna.page.ask('ben', ben.identity, NOW))!;
    expect(await ben.page.answer({ ...question, to: 'cleo' }, {}, NOW)).toBeNull();
    expect(await ben.page.answer({ ...question, seal: 'x' }, {}, NOW)).toBeNull();
  });

  it('has no signer without a device key', async () => {
    const page = new SigningKeys('ben', 'party_R', Promise.resolve(null));
    expect(await page.signer).toBeNull();
    expect(await page.ask('anna', { seal: 'k', sign: 's' }, NOW)).toBeNull();
  });
});
