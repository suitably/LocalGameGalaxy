// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QRScannerDialog } from './QRScannerDialog';

// The real html5-qrcode on a fake camera: its state between "start" and "playing" is the point.

interface FakeTrack {
  readyState: 'live' | 'ended';
  stop: () => void;
  applyConstraints: () => Promise<void>;
}

/** Camera requests that wait until the test grants them, with every track handed out. */
let grants: (() => void)[];
let refusals: ((error: Error) => void)[];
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

  // Loaded on demand, which takes real time; the tests below run on fake time.
  beforeAll(async () => {
    await import('./qrCamera');
  });
  beforeEach(() => {
    vi.useFakeTimers();
    grants = [];
    refusals = [];
    tracks = [];
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () =>
          new Promise((resolve, reject) => {
            grants.push(() => resolve(fakeStream()));
            refusals.push(reject);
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
      root.render(
        <QRScannerDialog
          open={open}
          onClose={onClose}
          onScan={vi.fn()}
          withoutCamera="use the link"
        />,
      ),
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
  const refuse = async (index: number, name: string, message: string) => {
    await act(async () => refusals[index](new DOMException(message, name)));
    await wait(0);
  };
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  const alertText = () => document.querySelector('[role="alert"]')?.textContent;
  const viewfinder = () => document.getElementById('qr-scanner-reader')!.parentElement!;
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
    act(() => button('common.cancel')!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    await show(false);
    expect(states()).toEqual(['ended']);
  });

  // The texts of #2455: Chrome, Safari and Firefox agree on the name only
  it.each([
    ['NotAllowedError', 'Permission denied', 'denied'],
    [
      'NotAllowedError',
      'The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.',
      'denied',
    ],
    [
      'NotAllowedError',
      'The request is not allowed by the user agent or the platform in the current context.',
      'denied',
    ],
    ['NotFoundError', 'Requested device not found', 'missing'],
    ['OverconstrainedError', 'Invalid constraint', 'missing'],
    ['NotReadableError', 'Could not start video source', 'failed'],
  ])('%s "%s" is said as "%s"', async (name, message, failure) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await openUntilCameraAsked();
    await refuse(0, name, message);
    expect(alertText()).toBe(`qrScanner.${failure} use the link`);
    expect(document.body.textContent).not.toContain(message);
    expect(JSON.stringify(log.mock.calls)).toContain(message);
    expect(getComputedStyle(viewfinder()).display).toBe('none');
    // Trying again cannot find a camera that is not there
    expect(button('common.retry') !== undefined).toBe(failure !== 'missing');
  });

  it('"Try again" asks for the camera once more and shows it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await openUntilCameraAsked();
    await refuse(0, 'NotAllowedError', 'Permission denied');
    await act(async () => button('common.retry')!.click());
    await wait(300);
    expect(alertText()).toBeUndefined();
    await grant(1);
    expect(states()).toEqual(['live']);
    expect(getComputedStyle(viewfinder()).display).toBe('flex');
    expect(button('common.retry')).toBeUndefined();
  });
});
