import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MicrophoneManager } from './MicrophoneManager';

const node = () => ({ connect: vi.fn(), gain: { value: 1 }, fftSize: 0 });

const contexts: FakeContext[] = [];
class FakeContext {
  state = 'running';
  onstatechange: (() => void) | null = null;
  createAnalyser = node;
  createGain = node;
  createMediaStreamSource = node;
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  constructor() {
    contexts.push(this);
  }
}

/** `getUserMedia` stays pending until the test grants or denies it. */
function fakeDevices() {
  const requests: { grant: () => () => void; deny: () => void }[] = [];
  const getUserMedia = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        requests.push({
          grant: () => {
            const stopTrack = vi.fn();
            resolve({ getTracks: () => [{ stop: stopTrack }] });
            return stopTrack;
          },
          deny: () => reject(new Error('denied')),
        });
      }),
  );
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  return { getUserMedia, requests };
}

describe('MicrophoneManager start/stop', () => {
  beforeEach(() => {
    contexts.length = 0;
    vi.stubGlobal('AudioContext', FakeContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gives the stream back when stopped while the microphone is pending', async () => {
    const { requests } = fakeDevices();
    const mic = new MicrophoneManager();
    const starting = mic.start('a');
    await mic.stop();
    const stopTrack = requests[0].grant();
    await starting;
    expect(stopTrack).toHaveBeenCalled();
    expect(mic.isActive).toBe(false);
    expect(contexts).toHaveLength(0);
  });

  it('opens one microphone for start, stop, start (StrictMode)', async () => {
    const { requests } = fakeDevices();
    const mic = new MicrophoneManager();
    const first = mic.start('a');
    void mic.stop();
    const second = mic.start('a');
    const firstTrack = requests[0].grant();
    const secondTrack = requests[1].grant();
    await Promise.all([first, second]);
    expect(firstTrack).toHaveBeenCalled();
    expect(secondTrack).not.toHaveBeenCalled();
    expect(mic.isActive).toBe(true);
    await mic.stop();
    expect(secondTrack).toHaveBeenCalled();
  });

  it('shares a pending start', async () => {
    const { getUserMedia, requests } = fakeDevices();
    const mic = new MicrophoneManager();
    const both = Promise.all([mic.start('a'), mic.start('a')]);
    requests[0].grant();
    await both;
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('reports a denied start and allows another try, but not after a stop', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { requests } = fakeDevices();
    const mic = new MicrophoneManager();
    const denied = mic.start('a');
    requests[0].deny();
    await expect(denied).rejects.toThrow('denied');

    const stopped = mic.start('a');
    await mic.stop();
    requests[1].deny();
    await expect(stopped).resolves.toBeUndefined();
  });

  it('opens again when started while the old context is still closing', async () => {
    const { requests } = fakeDevices();
    const mic = new MicrophoneManager();
    const first = mic.start('a');
    requests[0].grant();
    await first;
    const closing = mic.stop();
    const again = mic.start('a');
    requests[1].grant();
    await Promise.all([closing, again]);
    expect(mic.isActive).toBe(true);
  });
});
