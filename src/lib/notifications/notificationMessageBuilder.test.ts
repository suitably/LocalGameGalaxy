import { afterEach, describe, it, expect, vi } from 'vitest';
import deLocale from '../../../public/locales/de/translation.json';
import { PUBLIC_APP_URL } from '../publicAppUrl';
import type { NotificationCopy } from './notificationTypes';
import { buildGameDeepLink, buildTurnNotificationMessage } from './notificationMessageBuilder';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', async (original) => {
  const core = await original<typeof import('@capacitor/core')>();
  return { ...core, Capacitor: { ...core.Capacitor, isNativePlatform: () => native.value } };
});

vi.mock('../i18n', () => ({
  default: {
    t: (key: string, opts?: Record<string, string>) => {
      let value: unknown = deLocale;
      for (const part of key.split('.'))
        value = (value as Record<string, unknown> | undefined)?.[part];
      return typeof value === 'string'
        ? value.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => opts?.[name] ?? '')
        : key;
    },
  },
}));

const storyCopy: NotificationCopy = {
  turnBody: (actor) =>
    actor
      ? `${actor} hat den Abschnitt beendet. Du bist dran!`
      : 'Die Geschichte geht weiter – schreibe deinen Teil!',
};

describe('notificationMessageBuilder', () => {
  describe('link without a given origin', () => {
    afterEach(() => vi.unstubAllGlobals());

    it.each([
      ['the page itself in a browser', false, 'http://192.168.1.5:5173', 'http://192.168.1.5:5173'],
      ['the hosted app in the Android app', true, 'https://localhost', PUBLIC_APP_URL],
    ])('names %s', (_, isNative, origin, expected) => {
      native.value = isNative;
      vi.stubGlobal('window', { location: { origin, pathname: '/' } });
      expect(buildGameDeepLink({ gameType: 'guessart', gameId: 'g1' })).toBe(
        `${expected}/#/games/guessart?gameId=g1`,
      );
    });
  });

  describe('buildGameDeepLink', () => {
    it('generates a clean hash link with gameId, player and relay', () => {
      const link = buildGameDeepLink({
        gameType: 'guessart',
        gameId: 'game-123',
        playerId: 'player-abc',
        relayUrl: 'https://relay.example.com',
        origin: 'https://app.localgamegalaxy.com',
      });

      expect(link).toBe(
        'https://app.localgamegalaxy.com#/games/guessart?gameId=game-123&player=player-abc&gameRelay=https%3A%2F%2Frelay.example.com',
      );
    });

    it('generates minimal link when only gameId is provided', () => {
      const link = buildGameDeepLink({
        gameType: 'storyteller',
        gameId: 'story-456',
        origin: 'https://app.localgamegalaxy.com',
      });

      expect(link).toBe('https://app.localgamegalaxy.com#/games/storyteller?gameId=story-456');
    });
  });

  describe('buildTurnNotificationMessage for GuessArt', () => {
    it('formats draw notification with actor name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'guessart',
        gameName: 'GuessArt',
        gameId: 'game-123',
        actionType: 'draw',
        actorName: 'Bob',
        targetPlayerName: 'Alice',
        targetPlayerId: 'player-1',
        origin: 'https://example.com',
      });

      expect(msg.title).toBe('GuessArt: Du bist dran mit Zeichnen');
      expect(msg.body).toBe('Bob hat das Wort erraten. Jetzt zeichnest du.');
      expect(msg.tag).toBe('guessart-game-123');
      expect(msg.icon).toBe('/pwa/icon_full.png');
      expect(msg.url).toBe('https://example.com#/games/guessart?gameId=game-123&player=player-1');
      expect(msg.action).toBe('draw');
    });

    it('names the app when the game has no name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'guessart',
        gameId: 'game-123',
        actionType: 'draw',
        targetPlayerName: 'Alice',
        targetPlayerId: 'player-1',
      });
      expect(msg.title).toBe('Nexumia: Du bist dran mit Zeichnen');
    });

    it('formats draw notification without actor name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'guessart',
        gameName: 'GuessArt',
        gameId: 'game-123',
        actionType: 'draw',
        targetPlayerName: 'Alice',
        targetPlayerId: 'player-1',
        origin: 'https://example.com',
      });

      expect(msg.title).toBe('GuessArt: Du bist dran mit Zeichnen');
      expect(msg.body).toBe('Das Wort wurde erraten. Jetzt zeichnest du.');
    });

    it('formats guess notification with actor name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'guessart',
        gameName: 'GuessArt',
        gameId: 'game-123',
        actionType: 'guess',
        actorName: 'Alice',
        targetPlayerName: 'Bob',
        targetPlayerId: 'player-2',
        origin: 'https://example.com',
      });

      expect(msg.title).toBe('GuessArt: Du bist dran mit Raten');
      expect(msg.body).toBe('Alice hat fertig gezeichnet. Was ist es?');
      expect(msg.tag).toBe('guessart-game-123');
      expect(msg.url).toBe('https://example.com#/games/guessart?gameId=game-123&player=player-2');
      expect(msg.action).toBe('guess');
    });

    it('formats guess notification without actor name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'guessart',
        gameName: 'GuessArt',
        gameId: 'game-123',
        actionType: 'guess',
        origin: 'https://example.com',
      });

      expect(msg.title).toBe('GuessArt: Du bist dran mit Raten');
      expect(msg.body).toBe('Ein neues Bild wartet auf dich. Was ist es?');
    });
  });

  it('never tells a player in German that they are already drawing or guessing (#2450)', () => {
    const texts = Object.entries(deLocale.notifications);
    expect(texts.filter(([, text]) => /\bam (Zeichnen|Raten)\b/.test(String(text)))).toEqual([]);
  });

  describe('buildTurnNotificationMessage for Storyteller', () => {
    it('formats storyteller turn notification with author name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'storyteller',
        gameName: 'Geschichtenschreiber',
        copy: storyCopy,
        gameId: 'story-123',
        actionType: 'turn',
        actorName: 'Charlie',
        targetPlayerName: 'Dave',
        targetPlayerId: 'player-dave',
        origin: 'https://example.com',
      });

      expect(msg.title).toBe('Geschichtenschreiber: Du bist dran');
      expect(msg.body).toBe('Charlie hat den Abschnitt beendet. Du bist dran!');
      expect(msg.tag).toBe('storyteller-story-123');
      expect(msg.url).toBe(
        'https://example.com#/games/storyteller?gameId=story-123&player=player-dave',
      );
      expect(msg.action).toBe('turn');
    });

    it('formats storyteller turn notification without author name', () => {
      const msg = buildTurnNotificationMessage({
        gameType: 'storyteller',
        gameName: 'Geschichtenschreiber',
        copy: storyCopy,
        gameId: 'story-123',
        actionType: 'turn',
        origin: 'https://example.com',
      });

      expect(msg.title).toBe('Geschichtenschreiber: Du bist dran');
      expect(msg.body).toBe('Die Geschichte geht weiter – schreibe deinen Teil!');
    });
  });
});
