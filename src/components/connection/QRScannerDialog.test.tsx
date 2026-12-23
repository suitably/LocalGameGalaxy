// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QRScannerDialog } from './QRScannerDialog';

// The real html5-qrcode on a fake camera: its state between "start" and "playing" is the point.

interface FakeTrack {
  readyState: 'live' | 'ended';
  stop: () => void;
  applyConstraints: () => Promise<void>;
}

/** Camera requests that wait until the test grants them, with every track handed out. */
let grants: (() => void)[];
let tracks: FakeTrack[];

const fakeStream = () => {
  const track: FakeTrack = {
    readyState: 'live',
    stop: () => {
      track.readyState = 'ended';
    },
    applyConstraints: async () => {},
  };
  tracks.push(track);
  let own = [track];
  return {
    getVideoTracks: () => [...own],
    removeTrack: (gone: FakeTrack) => {
      own = own.filter((t) => t !== gone);
    },
  };
};

describe('QRScannerDialog camera', () => {
  let root: Root;
  const onClose = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    grants = [];
    tracks = [];
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () =>
          new Promise((resolve) => {
            grants.push(() => resolve(fakeStream()));
          }),
      },
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
      configurable: true,
      writable: true,
      value: null,
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    onClose.mockReset();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject');
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const show = (open: boolean) =>
    act(async () =>
      root.render(<QRScannerDialog open={open} onClose={onClose} onScan={vi.fn()} />),
    );
  const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const openUntilCameraAsked = async () => {
    await show(true);
    await wait(300);
  };
  const grant = async (index: number) => {
    await act(async () => grants[index]());
    await wait(0);
  };
  const states = () => tracks.map((track) => track.readyState);
  const videos = () => document.querySelectorAll('video').length;

  it('runs while open and stops when closed', async () => {
    await openUntilCameraAsked();
    await grant(0);
    expect(states()).toEqual(['live']);
    expect(videos()).toBe(1);
    await show(false);
    expect(states()).toEqual(['ended']);
  });

  it('never asks for the camera when closed at once', async () => {
    await show(true);
    await show(false);
    await wait(1000);
    expect(grants).toHaveLength(0);
  });

  it('ends off when closed while the camera is starting', async () => {
    await openUntilCameraAsked();
    await show(false);
    await wait(1000);
    await grant(0);
    expect(states()).toEqual(['ended']);
  });

  it('ends off when the page is left while the camera is starting', async () => {
    await openUntilCameraAsked();
    act(() => root.unmount());
    await grant(0);
    expect(states()).toEqual(['ended']);
  });

  it('keeps the camera of the reopened dialog when the first one starts late', async () => {
    await openUntilCameraAsked();
    await show(false);
    await openUntilCameraAsked();
    await grant(1);
    await grant(0);
    // tracks in the order they were granted: the reopened dialog's first
    expect(states()).toEqual(['live', 'ended']);
    expect(videos()).toBe(1);
    await show(false);
    expect(states()).toEqual(['ended', 'ended']);
  });

  it('Cancel closes at once, also before the first camera picture', async () => {
    await openUntilCameraAsked();
    await grant(0);
    const cancel = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'common.cancel',
    );
    act(() => cancel!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    await show(false);
    expect(states()).toEqual(['ended']);
  });
});
