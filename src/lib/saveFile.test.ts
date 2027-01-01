// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PIECE_BYTES, saveFile, saveTextFile } from './saveFile';

const app = vi.hoisted(() => ({ isNative: false, create: vi.fn(), write: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => app.isNative },
  registerPlugin: () => ({ create: app.create, write: app.write }),
}));

const clicked = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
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

/** What Android wrote, from the pieces it was given. */
const written = () =>
  app.write.mock.calls.map(([{ data }]) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));

it('asks for the place in the Android app, where nothing is downloaded', async () => {
  app.isNative = true;
  app.create.mockResolvedValue({ uri: 'content://place' });
  expect(await saveTextFile('a.csv', 'Ä', 'text/csv')).toBe(true);
  expect(app.create).toHaveBeenCalledWith({ name: 'a.csv' });
  expect(app.write).toHaveBeenCalledExactlyOnceWith({
    uri: 'content://place',
    data: btoa('\xc3\x84'),
    isFirst: true,
    isLast: true,
  });
  expect(clicked).not.toHaveBeenCalled();

  // The user went back.
  app.create.mockResolvedValue({});
  expect(await saveTextFile('a.csv', 'text', 'text/csv')).toBe(false);
  expect(app.write).toHaveBeenCalledOnce();

  app.create.mockRejectedValue(new Error('No app on this device can save files'));
  await expect(saveTextFile('a.csv', 'text', 'text/csv')).rejects.toThrow('No app');
});

it.each([
  ['empty', 0, 1],
  ['one piece', PIECE_BYTES, 1],
  ['one byte more', PIECE_BYTES + 1, 2],
  ['several pieces', 2.5 * PIECE_BYTES, 3],
])('hands a file that is not text to Android in pieces: %s', async (_, size, pieces) => {
  app.isNative = true;
  app.create.mockResolvedValue({ uri: 'content://place' });
  const bytes = new Uint8Array(size).map((_byte, i) => i % 251);
  await saveFile('song.mp3', new Blob([bytes]));
  expect(app.write).toHaveBeenCalledTimes(pieces);
  expect(Buffer.concat(written()).equals(Buffer.from(bytes))).toBe(true);
  const flags = app.write.mock.calls.map(([{ isFirst, isLast }]) => [isFirst, isLast]);
  expect(flags).toEqual(flags.map((_flag, i) => [i === 0, i === pieces - 1]));
});

it('stops at a piece that could not be written', async () => {
  app.isNative = true;
  app.create.mockResolvedValue({ uri: 'content://place' });
  app.write.mockRejectedValueOnce(new Error('full'));
  const file = new Blob([new Uint8Array(2 * PIECE_BYTES)]);
  await expect(saveFile('song.mp3', file)).rejects.toThrow('full');
  expect(app.write).toHaveBeenCalledOnce();
});
