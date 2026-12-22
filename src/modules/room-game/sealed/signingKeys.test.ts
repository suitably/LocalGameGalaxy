import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSealKeyPair, packPublicKey } from './sealCrypto';
import { SigningKeys, type KeyTalk } from './signingKeys';

const SECOND = 1000;

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: 0 }));
afterEach(() => vi.useRealTimers());

async function page(myId: string, isKnown = true) {
  const pair = await generateSealKeyPair();
  const keys = new SigningKeys({
    keyPair: Promise.resolve(pair),
    myId,
    channel: 'test',
    isKnown: () => isKnown,
    isUrgent: () => true,
    onDue: () => {},
  });
  return { keys, seal: await packPublicKey(pair.publicKey) };
}
const must = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error('nothing there');
  return value;
};
/** What `from` says to a question. */
const answer = (from: SigningKeys, question: KeyTalk, now: number) => {
  from.heardQuestion(question, now);
  return from.talk({}, now).then(must);
};

describe('an answer', () => {
  it('counts for 15 s', async () => {
    const [anna, ben] = [await page('anna'), await page('ben')];
    ben.keys.askAll();
    const reply = await answer(anna.keys, must(await ben.keys.talk({}, 0)), 0);
    expect(await ben.keys.accept(reply, 15 * SECOND)).toEqual([]);
    ben.keys.askAll();
    const again = must(await ben.keys.talk({}, 20 * SECOND));
    const inTime = await answer(anna.keys, again, 20 * SECOND);
    expect(await ben.keys.accept(inTime, 34 * SECOND)).toMatchObject([{ id: 'anna' }]);
  });

  it('cannot be sent again under the random value of a newer question', async () => {
    const [anna, ben] = [await page('anna'), await page('ben')];
    ben.keys.askAll();
    const old = await answer(anna.keys, must(await ben.keys.talk({}, 0)), 0);
    ben.keys.askAll();
    const { nonce } = must(must(await ben.keys.talk({}, 20 * SECOND)).ask);
    const relabelled = { ...old, boxes: old.boxes?.map((box) => ({ ...box, nonce })) };
    expect(await ben.keys.accept(relabelled, 20 * SECOND)).toEqual([]);
  });
});

describe('a question', () => {
  /** After how long Ben answers a question for these players. */
  const delayFor = async (to?: string[]) => {
    const onDue = vi.fn();
    const pair = await generateSealKeyPair();
    const ben = new SigningKeys({
      keyPair: Promise.resolve(pair),
      myId: 'ben',
      channel: 'test',
      isKnown: () => true,
      isUrgent: () => false,
      onDue,
      random: () => 0.8,
    });
    const seal = await packPublicKey(pair.publicKey);
    ben.heardQuestion({ from: 'anna', seal, ask: { nonce: 'n', to } }, 0);
    return onDue.mock.lastCall?.[0];
  };

  it('for just a few players is answered at once, one for the room spread over a second', async () => {
    expect(await delayFor(['ben'])).toBe(0);
    expect(await delayFor(['ben', 'cleo', 'dora', 'emil'])).toBe(800);
    expect(await delayFor()).toBe(800);
  });

  it('follows half a second after one that brought a key', async () => {
    const [anna, ben, cleo] = [await page('anna'), await page('ben'), await page('cleo')];
    anna.keys.want('ben', ben.seal, 0);
    const reply = await answer(ben.keys, must(await anna.keys.talk({}, 0)), 0);
    await anna.keys.accept(reply, 100);
    anna.keys.want('cleo', cleo.seal, 100);
    expect(await anna.keys.talk({}, 400)).toBeNull();
    expect(await anna.keys.talk({}, 500)).toMatchObject({ ask: { to: ['cleo'] } });
  });
});

describe('unknown devices', () => {
  it('share 16 places to be asked about, and free them after 30 s', async () => {
    const { keys, seal } = await page('ben', false);
    const wanted = Array.from({ length: 20 }, (_, i) => keys.want(`x${i}`, seal, 0));
    expect(wanted.filter(Boolean)).toHaveLength(16);
    expect(keys.want('x0', seal, 0)).toBe(true);
    expect(keys.want('late', seal, 30 * SECOND)).toBe(true);
  });
});
