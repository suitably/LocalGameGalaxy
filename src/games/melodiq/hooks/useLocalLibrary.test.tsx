// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLocalLibrary, type UseLocalLibraryResult } from './useLocalLibrary';

const folderHandles = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('../db', () => ({ default: { folderHandles } }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** A folder with one song, whose listing waits for `finish()`; `reads` counts the listings. */
function heldFolder(name: string) {
  let finish = () => {};
  const held = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const text = `#TITLE:${name}Song\n#ARTIST:A\n#BPM:120\n#MP3:a.mp3\n: 0 4 60 La\nE\n`;
  const file = { kind: 'file', name: 'a.txt', getFile: async () => new File([text], 'a.txt') };
  const folder = {
    reads: 0,
    handle: {
      kind: 'directory',
      name,
      queryPermission: async () => 'granted',
      entries: async function* () {
        folder.reads++;
        await held;
        yield ['a.txt', file];
      },
    } as unknown as FileSystemDirectoryHandle,
    finish: () => act(async () => finish()),
  };
  return folder;
}

let library: UseLocalLibraryResult;
function Probe() {
  const value = useLocalLibrary();
  useEffect(() => {
    library = value;
  });
  return null;
}

let unmount = () => {};
async function open(stored: Promise<unknown>) {
  folderHandles.get.mockReturnValue(stored);
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe />));
  unmount = () => act(() => root.unmount());
}
const storedFolder = (handle: FileSystemDirectoryHandle) => ({ handle, name: handle.name });
const pick = (handle: FileSystemDirectoryHandle) => {
  vi.stubGlobal('showDirectoryPicker', async () => handle);
  return act(async () => void library.selectFolder());
};
const titles = () => library.localSongs.map((s) => s.title);

beforeEach(() => {
  vi.stubGlobal('showDirectoryPicker', vi.fn());
});
afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe('song folder changed while one is being read (#2271)', () => {
  it('lists the songs of the folder picked last, whichever scan ends first', async () => {
    const old = heldFolder('Old');
    const next = heldFolder('New');
    await open(Promise.resolve(storedFolder(old.handle)));
    expect(library.isScanning).toBe(true);

    await pick(next.handle);
    expect(library.folderName).toBe('New');
    await old.finish();
    expect(titles()).toEqual([]);
    expect(library.isScanning).toBe(true);

    await next.finish();
    expect(titles()).toEqual(['NewSong']);
    expect(library.isScanning).toBe(false);
  });

  it('keeps the new songs when the old scan ends last', async () => {
    const old = heldFolder('Old');
    const next = heldFolder('New');
    await open(Promise.resolve(storedFolder(old.handle)));
    await pick(next.handle);
    await next.finish();
    await old.finish();
    expect(titles()).toEqual(['NewSong']);
    expect(library.isScanning).toBe(false);
  });

  it('does not list the old songs under the name of the new folder', async () => {
    const old = heldFolder('Old');
    await open(Promise.resolve(storedFolder(old.handle)));
    await old.finish();
    expect(titles()).toEqual(['OldSong']);
    await pick(heldFolder('New').handle);
    expect(library.folderName).toBe('New');
    expect(titles()).toEqual([]);
  });

  it('keeps the picked folder when the stored one is found late', async () => {
    const old = heldFolder('Old');
    const next = heldFolder('New');
    let find = (_: unknown) => {};
    await open(new Promise((resolve) => (find = resolve)));
    await pick(next.handle);
    await act(async () => find(storedFolder(old.handle)));
    await next.finish();
    expect(library.folderName).toBe('New');
    expect(titles()).toEqual(['NewSong']);
    expect(old.reads).toBe(0);
  });

  it('stays empty when the folder was disconnected during its scan', async () => {
    const old = heldFolder('Old');
    await open(Promise.resolve(storedFolder(old.handle)));
    await act(() => library.disconnectFolder());
    expect(library.isScanning).toBe(false);
    await old.finish();
    expect(titles()).toEqual([]);
    expect(library.hasFolder).toBe(false);
  });

  it('joins the running scan on a refresh of the same folder', async () => {
    const old = heldFolder('Old');
    await open(Promise.resolve(storedFolder(old.handle)));
    let refreshed = false;
    await act(async () => void library.rescanFolder().then(() => (refreshed = true)));
    expect(old.reads).toBe(1);
    expect(refreshed).toBe(false);
    await old.finish();
    expect(refreshed).toBe(true);
    expect(titles()).toEqual(['OldSong']);

    await act(() => library.rescanFolder());
    expect(old.reads).toBe(2);
  });
});
