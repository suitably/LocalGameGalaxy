import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanLocalDirectory, type ScanProgress } from './localLibraryProvider';

const SONG = '#TITLE:T\n#ARTIST:A\n#BPM:120\n#COVER:c.jpg\n: 0 4 60 La\nE\n';

const file = (name: string, content: string, onRead = () => {}) => ({
  kind: 'file',
  name,
  getFile: async () => {
    onRead();
    return new File([content], name);
  },
});

const folder = (name: string, children: Array<{ name: string }>) =>
  ({
    kind: 'directory',
    name,
    entries: async function* () {
      for (const child of children) yield [child.name, child];
    },
  }) as unknown as FileSystemDirectoryHandle;

describe('aborted scan (#2271)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stops before the next folder', async () => {
    const controller = new AbortController();
    const readSecond = vi.fn();
    const root = folder('Songs', [
      folder('A', [file('a.txt', SONG)]),
      folder('B', [file('b.txt', SONG, readSecond)]),
    ]);
    const onProgress = vi.fn(({ foundSongs }: ScanProgress) => {
      if (foundSongs === 1) controller.abort();
    });

    const scan = scanLocalDirectory(root, onProgress, { signal: controller.signal });
    await expect(scan).rejects.toThrow(/abort/i);
    expect(readSecond).not.toHaveBeenCalled();
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ foundSongs: 1 }));
  });

  it('creates no cover address once it is aborted', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cover');
    const controller = new AbortController();
    const readCover = vi.fn(() => controller.abort());
    const root = folder('Songs', [file('a.txt', SONG), file('c.jpg', 'jpg', readCover)]);

    const scan = scanLocalDirectory(root, undefined, { signal: controller.signal });
    await expect(scan).rejects.toThrow(/abort/i);
    expect(readCover).toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });
});
