import { describe, it, expect, beforeEach, vi } from 'vitest';
import { storage } from '../storage';
import { pushClient } from './pushClient';
import {
  getUserNtfyTopic,
  regenerateUserNtfyTopic,
  setNtfyServerUrl,
  setUserNtfyTopic,
} from './pushSettings';

describe('ntfy User Topic & PushClient', () => {
  beforeEach(() => {
    storage.clear();
  });

  describe('User Topic Storage & Generation', () => {
    it('generates a unique topic starting with lgg-user- when none exists', () => {
      const topic = getUserNtfyTopic();
      expect(topic).toMatch(/^lgg-user-[a-z0-9]+$/);
    });

    it('persists the generated topic across multiple calls', () => {
      const topic1 = getUserNtfyTopic();
      const topic2 = getUserNtfyTopic();
      expect(topic1).toBe(topic2);
    });

    it('allows setting and sanitizing a custom user topic', () => {
      setUserNtfyTopic('my-custom-topic-123!');
      expect(getUserNtfyTopic()).toBe('my-custom-topic-123_');
    });

    it('regenerates a new unique topic when requested', () => {
      const initialTopic = getUserNtfyTopic();
      const regenerated = regenerateUserNtfyTopic();
      expect(regenerated).toMatch(/^lgg-user-[a-z0-9]+$/);
      expect(regenerated).not.toBe(initialTopic);
      expect(getUserNtfyTopic()).toBe(regenerated);
    });
  });

  describe('PushClient ntfy URLs & Methods', () => {
    it('returns the configured user topic from getUserNtfyTopic()', () => {
      setUserNtfyTopic('test-user-topic');
      expect(pushClient.getUserNtfyTopic()).toBe('test-user-topic');
    });

    it('formats getUserNtfyUrl() with server and user topic', () => {
      setNtfyServerUrl('https://ntfy.example.com');
      setUserNtfyTopic('test-user-topic');
      expect(pushClient.getUserNtfyUrl()).toBe('https://ntfy.example.com/test-user-topic');
    });

    it('formats getUserNtfyAppScheme() with ntfy scheme and user topic', () => {
      setNtfyServerUrl('https://ntfy.example.com');
      setUserNtfyTopic('test-user-topic');
      expect(pushClient.getUserNtfyAppScheme()).toBe('ntfy://ntfy.example.com/test-user-topic');
    });

    it('defaults getNtfyUrl() to user topic when no args are provided', () => {
      setNtfyServerUrl('https://ntfy.sh');
      setUserNtfyTopic('alice-device-topic');
      expect(pushClient.getNtfyUrl()).toBe('https://ntfy.sh/alice-device-topic');
    });

    it('formats getNtfyUrl() for explicit lgg-user topic', () => {
      setNtfyServerUrl('https://ntfy.sh');
      expect(pushClient.getNtfyUrl('lgg-user-custom123')).toBe(
        'https://ntfy.sh/lgg-user-custom123',
      );
    });

    it('formats getNtfyUrl() for game and player IDs', () => {
      setNtfyServerUrl('https://ntfy.sh');
      expect(pushClient.getNtfyUrl('game123', 'p1')).toBe('https://ntfy.sh/lgg-game123-p1');
    });
  });

  describe('PushClient sendGamePushNotification suppression rules', () => {
    it('suppresses push notifications when sender and target player IDs match', async () => {
      const result = await pushClient.sendGamePushNotification({
        gameId: 'game-123',
        senderPlayerId: 'p1',
        targetPlayerId: 'p1',
        ntfyTopic: 'lgg-user-target',
        title: 'Test',
        body: 'Test',
      });
      expect(result).toBe('skipped');
    });

    it("skips this device's own topic, says when every channel failed (#2166)", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response('', { status: 500 }));
      setUserNtfyTopic('own-topic');
      const to = (ntfyTopic: string) =>
        pushClient.sendGamePushNotification({
          gameId: 'game-123',
          targetPlayerId: 'p2',
          ntfyTopic,
          title: 'Test',
          body: 'Test',
        });
      expect(await to('own-topic')).toBe('skipped');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(await to('lgg-user-target456')).toBe('failed');
      fetchSpy.mockRestore();
    });

    it('does NOT fall back to local device user topic if target topic and player are missing', async () => {
      setUserNtfyTopic('local-device-topic');
      const result = await pushClient.sendGamePushNotification({
        gameId: '',
        title: 'Test',
        body: 'Test',
      });
      // Should not dispatch to local user topic
      expect(result).toBe('skipped');
    });

    it('always dispatches direct ntfy when ntfyTopic is provided', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response('OK', { status: 200 }));
      const result = await pushClient.sendGamePushNotification({
        gameId: 'game-123',
        senderPlayerId: 'p1',
        targetPlayerId: 'p2',
        ntfyTopic: 'lgg-user-target456',
        title: 'GuessArt: Du bist dran mit Raten',
        body: 'Ein neues Bild wartet auf dich!',
      });
      expect(result).toBe('sent');
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://ntfy.sh/',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toMatchObject({
        topic: 'lgg-user-target456',
        message: 'Ein neues Bild wartet auf dich!',
      });
      fetchSpy.mockRestore();
    });

    it('counts as sent when only one of both channels worked (#2166)', async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async (url) =>
          url === '/api/push/send' ? new Response('{}') : new Response('', { status: 500 }),
        );
      const result = await pushClient.sendGamePushNotification({
        gameId: 'game-123',
        targetPlayerId: 'p2',
        ntfyTopic: 'lgg-user-target456',
        webPush: { endpoint: 'https://push.example/1', keys: { p256dh: 'a', auth: 'b' } },
        targetMethod: 'both',
        title: 'Test',
        body: 'Test',
      });
      expect(result).toBe('sent');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      fetchSpy.mockRestore();
    });
  });
});
