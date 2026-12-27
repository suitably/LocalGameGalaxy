// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { usePhoneMicStreaming } from './usePhoneMicStreaming';

const mic = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('../audio/MicrophoneManager', () => ({
  MicrophoneManager: class {
    start = mic.start;
    stop = async () => {};
    setGain = () => {};
    getPitch = () => null;
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const sendData = () => {};

it('reports why the microphone did not open until a retry works (#1467)', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let retry = () => {};
  const onFailure = vi.fn();
  function Phone({ isSinging }: { isSinging: boolean }) {
    const { micFailure, retryMic } = usePhoneMicStreaming({
      isSessionPlaying: true,
      isSinging,
      sendData,
    });
    onFailure(micFailure);
    return <button onClick={retryMic} ref={(el) => void (retry = () => el?.click())} />;
  }
  const root = createRoot(document.createElement('div'));
  const show = (isSinging: boolean) =>
    act(async () => root.render(<Phone isSinging={isSinging} />));

  mic.start.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
  await show(true);
  expect(onFailure).toHaveBeenLastCalledWith('denied');

  mic.start.mockRejectedValue(new DOMException('busy', 'NotReadableError'));
  await act(async () => retry());
  expect(onFailure).toHaveBeenLastCalledWith('unavailable');

  // not singing: nothing to complain about
  await show(false);
  expect(onFailure).toHaveBeenLastCalledWith(null);

  await show(true);
  mic.start.mockResolvedValue(undefined);
  await act(async () => retry());
  expect(onFailure).toHaveBeenLastCalledWith(null);
  await act(async () => root.unmount());
});
