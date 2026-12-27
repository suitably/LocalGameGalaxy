import { describe, expect, it, vi } from 'vitest';
import { loadPushWorker } from './serviceWorker.testUtils';

const APP = 'https://app.example';
const GAME = `${APP}/#/games/guessart?gameId=1`;
const FOREIGN = [
  'https://phishing.example/',
  '//phishing.example/x',
  '/\\phishing.example/x',
  'http://app.example/',
  'javascript:alert(1)',
  'https://',
];

describe('links of a push message (public/sw-push.js, #1741)', () => {
  it('keeps the link and icon of this app', () => {
    const { push } = loadPushWorker({ origin: APP });
    const { options } = push(JSON.stringify({ title: 'T', url: GAME, icon: '/pwa/other.png' }));
    expect(options).toMatchObject({ icon: '/pwa/other.png', data: { url: GAME } });
  });

  it.each(FOREIGN)('replaces %s by the start page and the app icon', (url) => {
    const { push } = loadPushWorker({ origin: APP });
    const { options } = push(JSON.stringify({ title: 'T', url, icon: url }));
    expect(options).toMatchObject({ icon: '/pwa/icon_full.png', data: { url: '/' } });
  });

  it('opens a game of this app, but no other page', async () => {
    const worker = loadPushWorker({ origin: APP });
    await worker.click({ url: GAME });
    expect(worker.openWindow).toHaveBeenLastCalledWith(GAME);
    for (const data of [...FOREIGN.map((url) => ({ url })), {}, undefined]) {
      await worker.click(data);
      expect(worker.openWindow).toHaveBeenLastCalledWith('/');
    }
  });

  it('leads an open tab to the game and leaves it where it is for a foreign link', async () => {
    const worker = loadPushWorker({ origin: APP });
    const tab = { focus: vi.fn(), navigate: vi.fn() };
    worker.windows.push(tab);
    await worker.click({ url: FOREIGN[0] });
    expect(tab.focus).toHaveBeenCalledTimes(1);
    expect(tab.navigate).not.toHaveBeenCalled();
    await worker.click({ url: GAME });
    expect(tab.navigate).toHaveBeenCalledWith(GAME);
  });
});
