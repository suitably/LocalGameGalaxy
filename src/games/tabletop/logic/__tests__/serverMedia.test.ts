/** Stored tables of server games get the server's current image addresses (#1329). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseServerGame } from '../tabletopServerApi';
import { refreshServerMedia } from '../serverMedia';

const companion = vi.hoisted(() => ({ active: true }));
vi.mock('../../../../lib/companion/companionSettings', async (original) => ({
  ...(await original<object>()),
  companionConnection: () =>
    companion.active ? { url: 'http://localhost:3000', token: 'T2' } : null,
  getHelperUrl: () => 'http://localhost:3000',
  getHelperBaseUrl: () => 'http://localhost:3000',
  getHelperToken: () => 'T2',
}));

const media = (host: string, token: string, file = 'a') =>
  `https://${host}/tabletop/media?path=%2Fgames%2F${file}.png&token=${token}`;
const RAW = JSON.stringify({
  name: 'My PCIO Game',
  widgets: {
    p1: { type: 'token', x: 10, y: 20, image: '/assets/a.png' },
    p2: { type: 'token', x: 30, y: 20, image: '/assets/b.png' },
  },
});
const stored = () =>
  parseServerGame('srv1', RAW, {
    '/assets/a.png': media('old.example', 'T1'),
    '/assets/b.png': media('old.example', 'T1', 'b'),
  });
const answer = vi.fn();

beforeEach(() => {
  companion.active = true;
  answer.mockReset();
  vi.stubGlobal('fetch', answer);
});
afterEach(() => vi.unstubAllGlobals());
const offer = (assetMap: Record<string, string>) =>
  answer.mockResolvedValue(new Response(JSON.stringify({ id: 'srv1', rawJson: RAW, assetMap })));

describe('refreshServerMedia', () => {
  it('replaces the old address and token and keeps files the server no longer has', async () => {
    offer({ '/assets/a.png': media('new.example', 'T2') });
    const old = await stored();
    old.widgets.p1.x = 99;
    const game = await refreshServerMedia('srv1', old);
    const text = JSON.stringify(game);
    expect(JSON.stringify(old)).toContain(media('old.example', 'T1'));
    expect(text).toContain(media('new.example', 'T2'));
    expect(text).not.toContain(media('old.example', 'T1'));
    expect(text).toContain(media('old.example', 'T1', 'b'));
    expect(game.widgets.p1.x).toBe(99);
    expect(answer.mock.calls[0][0]).toBe('http://localhost:3000/api/tabletop/games/srv1/raw');
  });

  it.each([
    ['is offline', () => answer.mockRejectedValue(new TypeError('Failed to fetch'))],
    [
      'does not know the game',
      () => answer.mockResolvedValue(new Response('{"error":"Game not found"}', { status: 404 })),
    ],
  ])('keeps the stored table when the server %s', async (_, prepare) => {
    prepare();
    const old = await stored();
    expect(await refreshServerMedia('srv1', old)).toBe(old);
  });

  it('asks no server for a game without its images or without a companion', async () => {
    const plain = await parseServerGame('srv1', RAW, {});
    expect(await refreshServerMedia('srv1', plain)).toBe(plain);
    companion.active = false;
    const old = await stored();
    expect(await refreshServerMedia('srv1', old)).toBe(old);
    expect(answer).not.toHaveBeenCalled();
  });
});
