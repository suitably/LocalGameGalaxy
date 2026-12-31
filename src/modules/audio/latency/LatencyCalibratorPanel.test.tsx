/** What the latency calibration says when it cannot measure (#2455). */
// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { MicrophoneManager } from '../MicrophoneManager';
import { LatencyCalibratorPanel } from './LatencyCalibratorPanel';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, values?: { error?: string }) => key + (values?.error ?? ''),
  }),
}));

const show = mountForTests();
const text = () => document.body.textContent;
const measure = vi.fn();
let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const calibrate = async () => {
  await show(
    <LatencyCalibratorPanel deviceId="" onComplete={vi.fn()} measureOneSample={measure} />,
  );
  await act(async () => document.querySelector('button')!.click());
};

it.each([
  ['NotAllowedError', 'Permission denied', 'melodiq.mic_failed.denied'],
  ['NotFoundError', 'Requested device not found', 'melodiq.mic_failed.unavailable'],
])('%s of the microphone is said in a sentence', async (name, message, sentence) => {
  const error = new DOMException(message, name);
  vi.spyOn(MicrophoneManager.prototype, 'start').mockRejectedValue(error);
  await calibrate();
  expect(text()).toContain(sentence);
  expect(text()).not.toContain(message);
  expect(log).toHaveBeenCalledWith(error);
});

it('does not blame the microphone when the measurement breaks later', async () => {
  vi.useFakeTimers();
  vi.spyOn(MicrophoneManager.prototype, 'start').mockResolvedValue(undefined);
  vi.spyOn(MicrophoneManager.prototype, 'context', 'get').mockReturnValue({} as AudioContext);
  measure.mockRejectedValue(new Error('beep broke'));
  await calibrate();
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(text()).toContain('latencyCalibrator.error');
  expect(text()).not.toContain('beep broke');
  expect(text()).not.toContain('melodiq.mic_failed');
});
