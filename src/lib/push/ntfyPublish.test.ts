import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../storage';
import { pushClient } from './pushClient';
import { setNtfyServerUrl } from './pushSettings';

// The relay is a Worker project of its own with Cloudflare's global types, which the app's
// type check does not know: loaded through the glob, it is run but not type-checked here.
const relayModules = import.meta.glob<{
  default: { fetch(request: Request, env: { NTFY_SERVER?: string }): Promise<Response> };
}>('../../../server/cloudflare-push-relay/worker.ts', { eager: true });
const relay = Object.values(relayModules)[0].default;

/** Titles as `notifications.turnTitle*` builds them from the name a user gave the game. */
const TITLES = [
  "Friday round: It's your turn",
  'Mäxchen: Du bist dran!',
  "Party 🎉: It's your turn",
  "Łukasz' Runde – Вечер: It's your turn",
];

describe('ntfy publishing', () => {
  /** What reached the ntfy server. A real `Request`, so a bad header throws as in a browser. */
  let received: Request[];

  beforeEach(() => {
    storage.clear();
    received = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      received.push(new Request(input, init));
      return new Response('{}', { status: 200 });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(TITLES)('sends the title "%s" unchanged', async (title) => {
    setNtfyServerUrl('https://ntfy.example.com/');

    const sent = await pushClient.sendDirectNtfyNotification({
      gameId: 'g1',
      ntfyTopic: 'lgg-user-anna',
      title,
      body: 'Ein neues Bild wartet auf dich! 🎨',
      url: 'https://app.example.com/guessart?game=g1',
    });

    expect(sent).toBe(true);
    expect(received).toHaveLength(1);
    expect(received[0].method).toBe('POST');
    expect(received[0].url).toBe('https://ntfy.example.com/');
    expect(await received[0].json()).toEqual({
      topic: 'lgg-user-anna',
      title,
      message: 'Ein neues Bild wartet auf dich! 🎨',
      click: 'https://app.example.com/guessart?game=g1',
      priority: 4,
      tags: ['game_die', 'tada'],
    });
  });

  it.each(TITLES)('sends the title "%s" unchanged through the relay', async (title) => {
    const response = await relay.fetch(
      new Request('https://relay.example.com/notify', {
        method: 'POST',
        body: JSON.stringify({
          gameId: 'g1',
          targetPlayerId: 'p2',
          title,
          body: 'Your move 🎨',
          url: 'https://app.example.com/guessart?game=g1',
        }),
      }),
      { NTFY_SERVER: 'https://ntfy.example.com' },
    );

    expect(await response.json()).toMatchObject({ success: true, ntfySent: 1, ntfyFailed: 0 });
    expect(received).toHaveLength(1);
    expect(received[0].url).toBe('https://ntfy.example.com/');
    expect(await received[0].json()).toEqual({
      topic: 'lgg-g1-p2',
      title,
      message: 'Your move 🎨',
      click: 'https://app.example.com/guessart?game=g1',
      priority: 4,
      tags: ['game_die', 'tada'],
    });
  });
});
