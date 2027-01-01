// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveTextFile } from './saveTextFile';

const app = vi.hoisted(() => ({ isNative: false, create: vi.fn(), write: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => app.isNative },
  registerPlugin: () => ({ create: app.create, write: app.write }),
}));

const clicked = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked(this.download);
  });
});
afterEach(() => vi.restoreAllMocks());

it('downloads the file in a browser', async () => {
  app.isNative = false;
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  await saveTextFile('a.csv', 'Ä', 'text/csv');
  expect(clicked).toHaveBeenCalledExactlyOnceWith('a.csv');
  expect(await (create.mock.calls[0][0] as Blob).text()).toBe('Ä');
  expect(app.create).not.toHaveBeenCalled();
});

it('asks for the place in the Android app, where nothing is downloaded', async () => {
  app.isNative = true;
  app.create.mockResolvedValue({ uri: 'content://place' });
  await saveTextFile('a.csv', 'text', 'text/csv');
  expect(app.create).toHaveBeenCalledWith({ name: 'a.csv' });
  expect(app.write).toHaveBeenCalledExactlyOnceWith({ uri: 'content://place', text: 'text' });
  expect(clicked).not.toHaveBeenCalled();

  // The user went back.
  app.create.mockResolvedValue({});
  await saveTextFile('a.csv', 'text', 'text/csv');
  expect(app.write).toHaveBeenCalledOnce();

  app.create.mockRejectedValue(new Error('No app on this device can save files'));
  await expect(saveTextFile('a.csv', 'text', 'text/csv')).rejects.toThrow('No app');
});
