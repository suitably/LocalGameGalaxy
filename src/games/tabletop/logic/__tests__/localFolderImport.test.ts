import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { supportsLocalFolderImport, pickAndLoadGameFolder } from '../localFolderImport';

describe('localFolderImport', () => {
  let originalWindow: typeof globalThis.window;

  beforeEach(() => {
    originalWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = {
      showDirectoryPicker: undefined,
    };
  });

  afterEach(() => {
    (globalThis as unknown as { window: unknown }).window = originalWindow;
    vi.restoreAllMocks();
  });

  it('detects if showDirectoryPicker is supported', () => {
    (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker = undefined;
    expect(supportsLocalFolderImport()).toBe(false);

    (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker = vi.fn();
    expect(supportsLocalFolderImport()).toBe(true);
  });

  it('throws when showDirectoryPicker is not supported', async () => {
    (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker = undefined;
    await expect(pickAndLoadGameFolder()).rejects.toThrow(
      'File System Access API wird von diesem Browser nicht unterstützt',
    );
  });

  it('reads directory with json and assets and returns TabletopGameDefinition', async () => {
    const validGameJson = JSON.stringify({
      name: 'Test BYOG Game',
      table: { width: 1600, height: 1000 },
      widgets: {
        card1: { id: 'card1', type: 'card', value: 'Ace' },
        board: { id: 'board', type: 'token', image: '/assets/board.png' },
        piece: { id: 'piece', type: 'token', image: 'piece.svg' },
      },
    });

    const mockJsonFile = {
      text: vi.fn().mockResolvedValue(validGameJson),
    };
    const mockImageFile = {
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    };

    const assets = {
      name: 'assets',
      kind: 'directory',
      async *entries() {
        const file = { arrayBuffer: async () => new TextEncoder().encode('<svg/>').buffer };
        yield ['piece.svg', { kind: 'file', getFile: async () => file }];
      },
    };
    const mockHandles = [
      ['assets', assets],
      ['game.json', { kind: 'file', getFile: () => Promise.resolve(mockJsonFile) }],
      ['board.png', { kind: 'file', getFile: () => Promise.resolve(mockImageFile) }],
    ];

    const mockDirHandle = {
      name: 'MyBoardGame',
      kind: 'directory',
      [Symbol.asyncIterator]: () => {
        let index = 0;
        return {
          async next() {
            if (index < mockHandles.length) {
              return { value: mockHandles[index++], done: false };
            }
            return { value: undefined, done: true };
          },
        };
      },
    };

    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = vi
      .fn()
      .mockResolvedValue(mockDirHandle);

    const createObjectURL = vi.spyOn(URL, 'createObjectURL');

    const result = await pickAndLoadGameFolder();
    expect(result.name).toBe('Test BYOG Game');
    const board = `data:image/png;base64,${btoa('\0'.repeat(8))}`;
    expect(result.assetFiles!['board.png']).toBe(board);
    // #1767: the stored and synced game must not depend on this page
    expect(result.widgets.board).toMatchObject({ image: board });
    expect(result.widgets.piece).toMatchObject({
      image: `data:image/svg+xml;base64,${btoa('<svg/>')}`,
    });
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('blob:');
  });

  it('throws error when no json file is found in directory', async () => {
    const mockHandles = [
      [
        'readme.txt',
        {
          kind: 'file',
          getFile: () =>
            Promise.resolve({
              text: () => Promise.resolve('hello'),
              arrayBuffer: () => Promise.resolve(new ArrayBuffer(5)),
            }),
        },
      ],
    ];

    const mockDirHandle = {
      name: 'EmptyFolder',
      kind: 'directory',
      [Symbol.asyncIterator]: () => {
        let index = 0;
        return {
          async next() {
            if (index < mockHandles.length) {
              return { value: mockHandles[index++], done: false };
            }
            return { value: undefined, done: true };
          },
        };
      },
    };

    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = vi
      .fn()
      .mockResolvedValue(mockDirHandle);

    await expect(pickAndLoadGameFolder()).rejects.toThrow('Keine JSON-Datei im Ordner gefunden');
  });
});
