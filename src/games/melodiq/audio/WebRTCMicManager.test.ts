import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPitchBundler, createPitchSequence } from '../logic/pitchFrames';
import { WebRTCMicManager } from './WebRTCMicManager';

const PHONE = 'phone-1';
const sung = (note: number) => ({ note, frequency: 440, volume: 0.5 });

describe('WebRTCMicManager', () => {
  let manager: WebRTCMicManager;
  let send: (message: unknown) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = new WebRTCMicManager('party', []);
    const link: Parameters<WebRTCMicManager['serveLink']>[0] = {
      onLine: (listener) => {
        send = (message) => listener(PHONE, JSON.stringify(message));
        return () => {};
      },
      onGone: () => () => {},
      sendLine: () => true,
      bufferedAmount: () => 0,
      broadcastLine: () => {},
      deviceIdOf: () => 'device-1',
    };
    manager.serveLink(link);
    send({ type: 'identify', name: 'Ada', connectionId: 'link', deviceId: 'device-1' });
  });

  afterEach(() => vi.useRealTimers());

  const heardNote = () => manager.getPitch(manager.getConnectedPeers()[0].peerId)?.note;

  it('hears a phone that stays connected in its next, shorter song', () => {
    const nextSeq = createPitchSequence();
    const sing = (note: number, messages: number) => {
      const bundler = createPitchBundler((m) => send(m), nextSeq, { maxFrames: 1 });
      for (let i = 0; i < messages; i++) bundler.push(sung(note), i * 33);
    };
    sing(60, 50);
    expect(heardNote()).toBe(60);
    sing(72, 10);
    expect(heardNote()).toBe(72);
  });
});
