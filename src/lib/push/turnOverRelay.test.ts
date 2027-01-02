/** One turn from the sending phone through the push relay to the ntfy app, both with their real code (#2607). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import relay, { type Env } from '../../../server/cloudflare-push-relay/worker';
import { storage } from '../storage';
import { pushClient } from './pushClient';
import { setNtfyServerUrl } from './pushSettings';

const RELAY = 'https://relay.example';
const NTFY = 'https://ntfy.sh';
const OWN_NTFY = 'https://ntfy.example';
const ANNA = 'lgg-user-anna';

type Answer = Record<string, unknown>;

describe('a turn sent with a push relay', () => {
  let env: Env;
  /** Messages that arrived, as `<server> <topic>`. */
  let arrived: string[];
  /** Whether the ntfy server takes a message; `count` is the number of earlier ones. */
  let accepts: (topic: string, count: number) => boolean;
  /** What the phone gets from the relay, made from the relay's real answer. */
  let relayAnswer: (answer: Response) => Promise<Response> | Response;

  const sendTurn = (targetRelayUrl?: string) =>
    pushClient.sendGamePushNotification({
      gameId: 'g',
      targetPlayerId: 'p2',
      senderPlayerId: 'p1',
      title: 'T',
      body: 'B',
      ntfyTopic: ANNA,
      targetRelayUrl,
    });
  const forAnna = () => arrived.filter((message) => message.endsWith(` ${ANNA}`));
  const changeAnswer = (change: (answer: Answer) => Answer) => {
    relayAnswer = async (res) => new Response(JSON.stringify(change(await res.json())));
  };

  beforeEach(() => {
    storage.clear();
    env = {};
    arrived = [];
    accepts = () => true;
    relayAnswer = (answer) => answer;
    let count = 0;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      const { origin } = new URL(request.url);
      if (origin === RELAY) return relayAnswer(await relay.fetch(request, env));
      const { topic } = (await request.json()) as { topic: string };
      if (!accepts(topic, count++)) return new Response('{}', { status: 429 });
      arrived.push(`${origin} ${topic}`);
      return new Response('{}');
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('arrives once when the relay delivers it', async () => {
    expect(await sendTurn(RELAY)).toBe('sent');
    expect(forAnna()).toEqual([`${NTFY} ${ANNA}`]);
  });

  it('arrives once without a relay', async () => {
    expect(await sendTurn()).toBe('sent');
    expect(arrived).toEqual([`${NTFY} ${ANNA}`]);
  });

  it.each<[string, () => Response]>([
    [
      'cannot be reached',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
    ['answers with an error', () => new Response('{}', { status: 500 })],
  ])('arrives once, sent directly, when the relay %s', async (_, answer) => {
    // Nothing of the relay runs, so only the phone can have sent the message.
    const phoneOnly = vi.spyOn(relay, 'fetch').mockImplementation(async () => answer());
    expect(await sendTurn(RELAY)).toBe('sent');
    expect(phoneOnly).toHaveBeenCalledOnce();
    expect(arrived).toEqual([`${NTFY} ${ANNA}`]);
  });

  it('arrives once, sent directly, when ntfy refuses everything from the relay', async () => {
    accepts = (_, count) => count >= 2; // the relay publishes to two topics
    expect(await sendTurn(RELAY)).toBe('sent');
    expect(arrived).toEqual([`${NTFY} ${ANNA}`]);
  });

  it("arrives once, sent directly, when the relay reached only the game's topic", async () => {
    let refused = false;
    accepts = (topic) => topic !== ANNA || refused || !(refused = true);
    expect(await sendTurn(RELAY)).toBe('sent');
    expect(arrived).toEqual([`${NTFY} lgg-g-p2`, `${NTFY} ${ANNA}`]);
  });

  describe('with an ntfy server of its own', () => {
    it('arrives once when phone and relay use the same one', async () => {
      env = { NTFY_SERVER: `${OWN_NTFY}/` };
      setNtfyServerUrl(OWN_NTFY);
      await sendTurn(RELAY);
      expect(forAnna()).toEqual([`${OWN_NTFY} ${ANNA}`]);
    });

    it('arrives on both when phone and relay use different ones', async () => {
      setNtfyServerUrl(OWN_NTFY);
      await sendTurn(RELAY);
      expect(forAnna()).toEqual([`${NTFY} ${ANNA}`, `${OWN_NTFY} ${ANNA}`]);
    });
  });

  describe('with a relay deployed earlier', () => {
    it('arrives once when the answer does not name the ntfy server', async () => {
      changeAnswer((answer) => ({ ...answer, ntfyServer: undefined }));
      await sendTurn(RELAY);
      expect(forAnna()).toHaveLength(1);
    });

    it('goes by the number sent when the answer lists no topics', async () => {
      changeAnswer(({ ntfySent }) => ({ ntfySent }));
      await sendTurn(RELAY);
      expect(forAnna()).toHaveLength(1);
    });

    it.each<[string, () => Response]>([
      ['no number of ntfy messages', () => new Response('{"success":true}')],
      ['no JSON', () => new Response('ok')],
      ['null', () => new Response('null')],
    ])('is still sent directly when the answer has %s', async (_, answer) => {
      relayAnswer = answer;
      expect(await sendTurn(RELAY)).toBe('sent');
      expect(forAnna()).toHaveLength(2);
    });
  });
});
