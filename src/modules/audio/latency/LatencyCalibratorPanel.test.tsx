/** What the latency calibration says when it cannot measure (#2455). */
// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { localeT } from '../../../lib/testing/localeT';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { MicrophoneManager } from '../MicrophoneManager';
import { LatencyCalibratorPanel } from './LatencyCalibratorPanel';

const keys = (key: string, values?: Record<string, unknown>) => key + (values?.error ?? '');
const lang = vi.hoisted(() => ({ t: undefined as unknown, i18n: { language: 'en' } }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => lang,
}));

const show = mountForTests();
const text = () => document.body.textContent;
const measure = vi.fn();
let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  lang.t = keys;
  lang.i18n.language = 'en';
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

it.each([
  ['de', 'Schwelle auf 4,0 % gesetzt', 'Letzter Pegel: 1,3 % bei Schwelle 4,0 %'],
  ['en', 'Threshold set to 4.0 %', 'Last peak: 1.3 % vs threshold 4.0 %'],
] as const)('writes the levels as numbers of the language: %s (#2444)', async (lng, set, hint) => {
  lang.t = localeT(lng);
  lang.i18n.language = lng;
  vi.useFakeTimers();
  vi.spyOn(MicrophoneManager.prototype, 'start').mockResolvedValue(undefined);
  vi.spyOn(MicrophoneManager.prototype, 'context', 'get').mockReturnValue({} as AudioContext);
  vi.spyOn(MicrophoneManager.prototype, 'getCurrentVolume').mockReturnValue(0);
  measure.mockResolvedValue({ found: false, latency: 0, peak: 0.0126 });
  await calibrate();
  await act(async () => vi.advanceTimersByTimeAsync(700));
  expect(text()).toContain(set);
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(text()).toContain(hint);
});
