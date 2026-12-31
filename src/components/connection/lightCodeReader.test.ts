// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readLightCodes } from './lightCodeReader';

const scanFile = vi.hoisted(() => vi.fn<() => Promise<string>>());
vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class {
    scanFile = scanFile;
  },
}));

const viewfinder = document.createElement('div');
const context = { drawImage: vi.fn(), fillRect: vi.fn() };

beforeEach(() => {
  vi.useFakeTimers();
  scanFile.mockReset();
  viewfinder.replaceChildren();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob()));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const showCamera = () => {
  const video = document.createElement('video');
  Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
  viewfinder.append(video);
};

it('waits for the camera, goes on after pictures without a code and stops for good', async () => {
  const onScan = vi.fn();
  const stop = readLightCodes(viewfinder, 'reader', onScan);
  await vi.advanceTimersByTimeAsync(300);
  expect(scanFile).not.toHaveBeenCalled();

  showCamera();
  scanFile.mockRejectedValueOnce('no code').mockResolvedValue('code');
  await vi.advanceTimersByTimeAsync(300);
  expect(onScan).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(300);
  expect(onScan).toHaveBeenCalledExactlyOnceWith('code');

  stop();
  await vi.advanceTimersByTimeAsync(3000);
  expect(scanFile).toHaveBeenCalledTimes(2);
});

it('takes small pictures, because the decoder never releases them', async () => {
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob');
  showCamera();
  scanFile.mockRejectedValue('no code');
  const stop = readLightCodes(viewfinder, 'reader', vi.fn());
  await vi.advanceTimersByTimeAsync(0);
  stop();
  expect(toBlob).toHaveBeenCalledExactlyOnceWith(expect.any(Function), 'image/jpeg', 0.8);
});

it('drops a result that comes after it was stopped', async () => {
  showCamera();
  let decoded = (_: string) => {};
  scanFile.mockReturnValue(new Promise((resolve) => (decoded = resolve)));
  const onScan = vi.fn();
  const stop = readLightCodes(viewfinder, 'reader', onScan);
  await vi.advanceTimersByTimeAsync(0);
  expect(scanFile).toHaveBeenCalledOnce();
  stop();
  decoded('late');
  await vi.advanceTimersByTimeAsync(1000);
  expect(onScan).not.toHaveBeenCalled();
});
