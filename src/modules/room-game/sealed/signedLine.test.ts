import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSealKeyPair, packPublicKey } from './sealCrypto';
import {
  canonicalJson,
  generateSignKeyPair,
  openProof,
  signMessage,
  type Signed,
} from './signCrypto';
import { SignedLine, type OnSignedLine, type SignedLineOptions } from './signedLine';
import type { KeyTalk } from './signingKeys';

interface Note {
  type?: 'NOTE' | 'PING';
  text: string;
}
type OnWire = OnSignedLine<Note>;

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }));
afterEach(() => vi.useRealTimers());

/** Lines that hear each other, a moment later. */
class Room {
  readonly lines: SignedLine<Note>[] = [];
  readonly sent: OnWire[] = [];
  /** Every run is alike. */
  private seed = 1;
  private readonly random = () => (this.seed = (this.seed * 48271) % 2147483647) / 2147483647;
  private queue: { from: SignedLine<Note> | null; message: OnWire }[] = [];

  async join(
    id: string,
    options: Partial<SignedLineOptions<Note>> & { pair?: CryptoKeyPair } = {},
  ) {
    const pair = options.pair ?? (await generateSealKeyPair());
    const heard: string[] = [];
    const line: SignedLine<Note> = new SignedLine<Note>({
      scope: 'test',
      roomId: 'R',
      myId: id,
      keyPair: Promise.resolve(pair),
      send: (message) => this.queue.push({ from: line, message }),
      kindOf: (message) => message.type ?? 'STATE',
      isRepeatable: (message) => message.type === undefined,
      isKnown: () => true,
      onMessage: (message, proof) => heard.push(`${proof?.by}: ${message.text}`),
      random: this.random,
      ...options,
    });
    this.lines.push(line);
    const seal = await packPublicKey(pair.publicKey);
    return { line, heard, pair, seal, leave: () => this.lines.splice(this.lines.indexOf(line), 1) };
  }

  /** Somebody puts `message` on the wire. */
  inject(message: OnWire): void {
    this.queue.push({ from: null, message });
  }

  async run(ms: number): Promise<void> {
    for (let passed = 0; passed <= ms; passed += 100) {
      await Promise.all(this.lines.map((line) => line.idle()));
      for (const { from, message } of this.queue.splice(0)) {
        this.sent.push(message);
        for (const line of this.lines)
          if (line !== from) line.receive(JSON.parse(JSON.stringify(message)) as OnWire);
      }
      await Promise.all(this.lines.map((line) => line.idle()));
      vi.advanceTimersByTime(100);
    }
  }

  /** Questions and answers sent so far. */
  get talks(): KeyTalk[] {
    return this.sent.filter(
      (m): m is KeyTalk & { type: 'ROOM_KEYS'; roomId: string } =>
        (m as { type?: string }).type === 'ROOM_KEYS',
    );
  }
}

const signed = (message: OnWire | undefined) => message as Signed<Note>;

describe('SignedLine', () => {
  it('passes a message on once the device has vouched for the signing key', async () => {
    const room = new Room();
    const [anna, ben] = [await room.join('anna'), await room.join('ben')];
    anna.line.publish({ type: 'NOTE', text: 'hello' });
    await room.run(0);
    expect(ben.heard).toEqual([]);
    await room.run(2000);
    expect(ben.heard).toEqual(['anna: hello']);
  });

  it('gives a newcomer the state that was signed long before and is only repeated', async () => {
    const room = new Room();
    const anna = await room.join('anna');
    for (const text of ['old', 'now']) anna.line.publish({ text });
    await room.run(100);
    const [old] = room.sent;
    const ben = await room.join('ben');
    ben.line.start();
    await room.run(2000);
    // The old one is lower than what Anna's device named, the current one is not.
    room.inject(old);
    anna.line.publish({ text: 'now' });
    await room.run(1000);
    expect(ben.heard).toEqual(['anna: now']);
  });

  it('does not take what was said before the page opened, nor anything twice', async () => {
    const room = new Room();
    const anna = await room.join('anna');
    anna.line.publish({ type: 'NOTE', text: 'one' });
    anna.line.publish({ type: 'NOTE', text: 'two' });
    await room.run(100);
    const [one, two] = room.sent;
    const ben = await room.join('ben');
    room.inject(one);
    await room.run(2000);
    expect(ben.heard).toEqual([]);
    for (const message of [two, two, one]) room.inject(message);
    await room.run(1000);
    expect(ben.heard).toEqual(['anna: two']);
  });

  it('takes nothing from a page that is gone, not even with its recorded answer', async () => {
    const room = new Room();
    const anna = await room.join('anna');
    const ben = await room.join('ben');
    ben.line.start();
    anna.line.publish({ text: 'state' });
    await room.run(3000);
    anna.leave();
    const recorded = [...room.sent];
    const cleo = await room.join('cleo');
    cleo.line.start();
    for (const message of recorded) room.inject(message);
    await room.run(20_000);
    expect(cleo.heard).toEqual([]);
  });

  it('knows a reloaded page again, and several pages of one device', async () => {
    const room = new Room();
    const [anna, ben] = [await room.join('anna'), await room.join('ben')];
    anna.line.publish({ type: 'NOTE', text: 'first page' });
    await room.run(3000);
    const second = await room.join('anna', { pair: anna.pair });
    second.line.publish({ type: 'NOTE', text: 'second page' });
    await room.run(5000);
    anna.line.publish({ type: 'NOTE', text: 'first page again' });
    await room.run(100);
    expect(ben.heard).toEqual(['anna: first page', 'anna: second page', 'anna: first page again']);
  });

  it('drops what another device signed in the name of a player, however often', async () => {
    const room = new Room();
    const [anna, ben] = [await room.join('anna'), await room.join('ben')];
    const forger = await generateSignKeyPair();
    const sign = await packPublicKey(forger.publicKey);
    for (let at = 1; at <= 20; at++) {
      const sender = { by: 'anna', seal: anna.seal, sign, at: 1000 * at };
      const note = { type: 'NOTE' as const, text: 'forged' };
      room.inject(await signMessage('test', note, forger.privateKey, sender));
      await room.run(500);
    }
    anna.line.publish({ type: 'NOTE', text: 'real' });
    await room.run(3000);
    // Anna's own message is not pushed out for good, and nothing forged gets through.
    expect(ben.heard).toEqual(['anna: real']);
  });

  it('does not take a message or an answer of another room or protocol', async () => {
    const room = new Room();
    const anna = await room.join('anna');
    const other = await room.join('ben', { scope: 'other' });
    other.line.start();
    anna.line.publish({ type: 'NOTE', text: 'hello' });
    await room.run(5000);
    expect(other.heard).toEqual([]);
  });

  it('reports unsigned messages, and drops far too long ones unread', async () => {
    const room = new Room();
    const anna = await room.join('anna');
    const unsigned: string[] = [];
    const ben = await room.join('ben', { onUnsigned: (message) => unsigned.push(message.text) });
    room.inject({ text: 'old app' });
    room.inject({ text: 'x'.repeat(100_000) });
    anna.line.publish({ type: 'NOTE', text: 'x'.repeat(100_000) });
    await room.run(3000);
    expect([ben.heard, unsigned]).toEqual([[], ['old app']]);
  });
});

describe('questions and answers', () => {
  /** A room of `size` in which everybody knows everybody. */
  async function fullRoom(size: number) {
    const room = new Room();
    const members = [];
    for (let i = 0; i < size; i++) members.push(await room.join(`p${i}`));
    for (const { line } of members) {
      line.start();
      line.publish({ type: 'PING', text: 'here' });
    }
    await room.run(6000);
    return { room, members };
  }

  it('stay few when a whole room of 30 arrives, and when one of them reloads', async () => {
    const { room, members } = await fullRoom(30);
    for (const { heard } of members) expect(new Set(heard).size).toBe(29);
    const arrival = room.talks.length;
    const [gone] = members;
    gone.leave();
    const back = await room.join('p0', { pair: gone.pair });
    back.line.start();
    back.line.publish({ type: 'PING', text: 'back' });
    for (const { line } of members.slice(1)) line.publish({ type: 'PING', text: 'here' });
    await room.run(6000);
    expect(new Set(back.heard).size).toBe(29);
    for (const { heard } of members.slice(1)) expect(heard).toContain('p0: back');
    expect(arrival).toBeLessThanOrEqual(3 * 30);
    expect(room.talks.length - arrival).toBeLessThanOrEqual(2 * 30);
  }, 30_000);

  it('do not grow with invented signing keys', async () => {
    const { room, members } = await fullRoom(6);
    const before = room.talks.length;
    const forger = await generateSignKeyPair();
    const sign = await packPublicKey(forger.publicKey);
    for (let at = 1; at <= 100; at++) {
      const { seal } = members[at % 6];
      const sender = { by: `p${at % 6}`, seal, sign, at };
      const note = { type: 'NOTE' as const, text: 'forged' };
      room.inject(await signMessage('test', note, forger.privateKey, sender));
      await room.run(200);
    }
    // 30 s: each device asks and answers every 10 s at most, once the answers bring nothing new.
    expect(room.talks.length - before).toBeLessThanOrEqual(6 * 10);
    expect(members.flatMap((m) => m.heard).filter((h) => h.includes('forged'))).toEqual([]);
  }, 30_000);

  it('leave known players their places when unknown devices ask for all of them', async () => {
    const room = new Room();
    const known = new Set<string>();
    const isKnown = (id: string) => known.has(id);
    const [anna, ben] = [await room.join('anna', { isKnown }), await room.join('ben', { isKnown })];
    known.add('ben');
    const nonces = Array.from({ length: 40 }, (_, i) => `nonce${i}`);
    for (const nonce of nonces)
      room.inject({ type: 'ROOM_KEYS', roomId: 'R', from: nonce, seal: ben.seal, ask: { nonce } });
    ben.line.start();
    await room.run(2500);
    const answers = room.talks.filter((t) => t.from === 'anna').flatMap((t) => t.boxes ?? []);
    expect(answers.filter((b) => b.to === 'ben')).toHaveLength(1);
    // 8 unknown ones per answer, one answer per second.
    expect(answers.length).toBeLessThanOrEqual(1 + 3 * 8);
    expect(anna.heard).toEqual([]);
  });

  it('are not answered for others, and an answer to an old question does not count', async () => {
    const room = new Room();
    const [anna, ben] = [await room.join('anna'), await room.join('ben')];
    const ask = { nonce: 'n', to: ['cleo'] };
    room.inject({ type: 'ROOM_KEYS', roomId: 'R', from: 'x', seal: ben.seal, ask });
    await room.run(3000);
    expect(room.talks).toHaveLength(1);
    // Ben's question, whose answer arrives only after 16 s.
    ben.line.start();
    await room.run(100);
    const question = room.talks.at(-1);
    await room.run(3000);
    const late = room.talks.filter((t) => t.from === 'anna' && t.boxes);
    expect(question?.ask).toBeDefined();
    expect(late).toHaveLength(1);
    const cleo = await room.join('ben', { pair: ben.pair });
    for (const talk of late) room.inject(talk as OnWire);
    anna.line.publish({ type: 'NOTE', text: 'hi' });
    await room.run(0);
    expect(cleo.heard).toEqual([]);
  });
});

describe('reading what others send', () => {
  const values: unknown[] = [
    ...[undefined, null, 0, -1, 1.5, NaN, Infinity, 2 ** 60, '', 'x', '__proto__', true, []],
    ...[{}, [null], { length: 3 }, 'A'.repeat(86), { box: 1 }, [{ to: 'ben', nonce: 'n' }]],
  ];

  it('survives any proof, question and answer', async () => {
    const room = new Room();
    const [anna, ben] = [await room.join('anna'), await room.join('ben', { onUnsigned: () => {} })];
    anna.line.publish({ type: 'NOTE', text: 'real' });
    await room.run(0);
    const real = signed(room.sent[0]);
    const receive = (message: unknown) => ben.line.receive(message as OnWire);
    for (const value of values) {
      receive(value);
      receive({ ...real, proof: value });
      for (const field of ['by', 'seal', 'sign', 'at', 'sig'])
        receive({ ...real, proof: { ...real.proof, [field]: value } });
      const talk = { type: 'ROOM_KEYS', roomId: 'R', from: 'anna', seal: anna.seal };
      for (const field of ['from', 'seal', 'ask', 'boxes']) receive({ ...talk, [field]: value });
      for (const field of ['nonce', 'to'])
        receive({ ...talk, ask: { nonce: 'n', [field]: value } });
      for (const field of ['to', 'nonce', 'box'])
        receive({ ...talk, boxes: [{ to: 'ben', nonce: 'n', box: 'b', [field]: value }] });
    }
    await room.run(2000);
    // Changing anything of a signed message ends it, and the line still works.
    expect(ben.heard.filter((h) => h !== 'anna: real')).toEqual([]);
    anna.line.publish({ type: 'NOTE', text: 'still here' });
    await room.run(12_000);
    expect(ben.heard.at(-1)).toBe('anna: still here');
  });

  it('signs the same text on both ways, whatever the message holds', async () => {
    const pair = await generateSignKeyPair();
    const seal = await packPublicKey((await generateSealKeyPair()).publicKey);
    const sender = { by: 'anna', seal, sign: await packPublicKey(pair.publicKey), at: 1 };
    for (const value of values) {
      const message = { b: value, a: { d: [value], c: value }, ä: '\ud800"\u2028' };
      const sent = await signMessage('test', message, pair.privateKey, sender);
      // A BroadcastChannel clones the object, a broker carries JSON.
      expect(await openProof('test', structuredClone(sent))).not.toBeNull();
      expect(await openProof('test', JSON.parse(JSON.stringify(sent)) as object)).not.toBeNull();
      expect(canonicalJson(JSON.parse(JSON.stringify(message)))).toBe(canonicalJson(message));
    }
  });
});
