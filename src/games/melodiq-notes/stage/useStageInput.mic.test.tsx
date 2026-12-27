// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../../hooks/notifyContextCore';
import type { StageEngine } from './engine/StageEngine';
import { useStageInput } from './useStageInput';

const node = () => ({ connect: vi.fn(), gain: { value: 1 }, fftSize: 0 });
class FakeContext {
  state = 'running';
  createAnalyser = node;
  createGain = node;
  createMediaStreamSource = node;
  close = async () => {
    this.state = 'closed';
  };
}

interface FakeTrack {
  readyState: 'live' | 'ended';
  stop: () => void;
}

/** Microphone requests that wait until the test answers them, with every track handed out. */
let requests: { grant: () => void; deny: (error?: Error) => void }[];
let tracks: FakeTrack[];

const engine = { focus: null } as unknown as StageEngine;
const notify = vi.fn();
let input: ReturnType<typeof useStageInput>;
const Probe = ({ onInput }: { onInput: (next: typeof input) => void }) => {
  const next = useStageInput(engine);
  useEffect(() => {
    onInput(next);
  });
  return null;
};

describe('microphone of the stage while it is still starting', () => {
  let root: Root;

  beforeEach(() => {
    requests = [];
    tracks = [];
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: () =>
          new Promise((resolve, reject) => {
            requests.push({
              grant: () => {
                const track: FakeTrack = {
                  readyState: 'live',
                  stop: () => {
                    track.readyState = 'ended';
                  },
                };
                tracks.push(track);
                resolve({ getTracks: () => [track] });
              },
              deny: (error = new Error('no device')) => reject(error),
            });
          }),
      },
    });
    root = createRoot(document.createElement('div'));
    notify.mockClear();
    act(() =>
      root.render(
        <NotifyContext value={notify}>
          <Probe onInput={(next) => (input = next)} />
        </NotifyContext>,
      ),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const choose = (source: 'keys' | 'mic') => act(async () => input.choose(source));
  const grantAll = () => act(async () => requests.forEach((request) => request.grant()));
  const states = () => tracks.map((track) => track.readyState);

  it('turns on, and off again with another input', async () => {
    await choose('mic');
    await grantAll();
    expect(input.micActive).toBe(true);
    expect(states()).toEqual(['live']);
    await choose('keys');
    expect(input.micActive).toBe(false);
    expect(states()).toEqual(['ended']);
  });

  it('ends off when the user leaves', async () => {
    await choose('mic');
    act(() => root.unmount());
    await grantAll();
    expect(states()).toEqual(['ended']);
  });

  it('ends off when the user switches to the keyboard', async () => {
    await choose('mic');
    await choose('keys');
    await grantAll();
    expect(states()).toEqual(['ended']);
    expect(input.micActive).toBe(false);
  });

  it('opens one microphone when it is chosen twice', async () => {
    await choose('mic');
    await choose('mic');
    await grantAll();
    expect(states()).toEqual(['live']);
    act(() => root.unmount());
    expect(states()).toEqual(['ended']);
  });

  it('keeps only the last one for microphone, keyboard, microphone', async () => {
    await choose('mic');
    await choose('keys');
    await choose('mic');
    await grantAll();
    expect(states()).toEqual(['ended', 'live']);
    expect(input.micActive).toBe(true);
    await choose('keys');
    expect(states()).toEqual(['ended', 'ended']);
  });

  it.each([
    [new DOMException('', 'NotAllowedError'), 'mic_denied'],
    [new DOMException('', 'NotFoundError'), 'mic_unavailable'],
  ])('says why it did not start and goes back to automatic input (%s)', async (error, key) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await choose('mic');
    expect(input.source).toBe('mic');
    await act(async () => requests[0].deny(error));
    expect(input.source).toBe('keys');
    expect(notify).toHaveBeenCalledExactlyOnceWith(`games.melodiq_notes.stage.${key}`, 'warning');
  });

  it('keeps quiet when it fails after another input was chosen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await choose('mic');
    await choose('keys');
    await act(async () => requests[0].deny());
    expect(input.source).toBe('keys');
    expect(notify).not.toHaveBeenCalled();
  });

  it('can be chosen again after the permission was denied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await choose('mic');
    await act(async () => requests[0].deny());
    expect(input.micActive).toBe(false);
    await choose('mic');
    await act(async () => requests[1].grant());
    expect(input.micActive).toBe(true);
  });
});
