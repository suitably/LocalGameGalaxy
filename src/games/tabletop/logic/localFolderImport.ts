/**
 * Local folder import using the File System Access API [ID: GAME-TABLETOP-LOCAL-IMPORT]
 */
import { TabletopError } from './tabletopErrors';
import { parsePcioFile } from './pcioParser';
import { detectMimeType, uint8ArrayToBase64 } from './pcioAssetUtils';
import type { TabletopGameDefinition } from './types';

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
}

interface FileSystemFileHandleLike extends FileSystemHandleLike {
  kind: 'file';
  getFile(): Promise<File>;
}

interface FileSystemDirectoryHandleLike extends FileSystemHandleLike {
  kind: 'directory';
  [Symbol.asyncIterator]?: () => AsyncIterableIterator<[string, FileSystemHandleLike]>;
  entries?: () => AsyncIterableIterator<[string, FileSystemHandleLike]>;
}

/** Returns true if the browser supports the File System Access API */
export function supportsLocalFolderImport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

function iterateDirectory(
  dirHandle: FileSystemDirectoryHandleLike,
): AsyncIterable<[string, FileSystemHandleLike]> {
  if (typeof dirHandle[Symbol.asyncIterator] === 'function') {
    return dirHandle as AsyncIterable<[string, FileSystemHandleLike]>;
  }
  if (typeof dirHandle.entries === 'function') {
    return {
      [Symbol.asyncIterator]: () => dirHandle.entries!(),
    };
  }
  return {
    async *[Symbol.asyncIterator]() {
      // Empty iterator fallback
    },
  };
}

/**
 * Reads one image of the folder as a `data:` URI, like the archive import does, and files it under
 * every path a game may name it by. Never an object URL: the game is stored and sent to the phones,
 * and `blob:` URLs end with the page that made them (#1767).
 */
async function addAsset(assetFiles: Record<string, string>, name: string, file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const dataUri = `data:${detectMimeType(bytes, name)};base64,${uint8ArrayToBase64(bytes)}`;
  for (const path of [name, `/${name}`, `assets/${name}`, `/assets/${name}`]) {
    assetFiles[path] = dataUri;
  }
}

/** Opens a directory picker and imports a game folder: its JSON file and the images next to it. */
export async function pickAndLoadGameFolder(
  fallbackName?: string,
): Promise<TabletopGameDefinition> {
  const windowWithPicker = window as unknown as {
    showDirectoryPicker: (opts?: Record<string, unknown>) => Promise<FileSystemDirectoryHandleLike>;
  };

  if (!windowWithPicker.showDirectoryPicker) {
    throw new TabletopError('folder_unsupported');
  }

  const dirHandle = await windowWithPicker.showDirectoryPicker({ mode: 'read' });
  const assetFiles: Record<string, string> = {};
  let jsonText: string | null = null;
  const folderName = dirHandle.name;

  for await (const [name, handle] of iterateDirectory(dirHandle)) {
    if (handle.kind === 'file') {
      const fileHandle = handle as FileSystemFileHandleLike;
      const file = await fileHandle.getFile();
      if (name.toLowerCase().endsWith('.json') && jsonText === null) {
        jsonText = await file.text();
      } else {
        await addAsset(assetFiles, name, file);
      }
    } else if (handle.kind === 'directory' && name === 'assets') {
      const assetsDir = handle as FileSystemDirectoryHandleLike;
      for await (const [assetName, assetHandle] of iterateDirectory(assetsDir)) {
        if (assetHandle.kind === 'file') {
          const assetFile = await (assetHandle as FileSystemFileHandleLike).getFile();
          await addAsset(assetFiles, assetName, assetFile);
        }
      }
    }
  }

  if (!jsonText) {
    throw new TabletopError('folder_no_json');
  }

  return parsePcioFile(jsonText, { assetFiles, defaultName: folderName, fallbackName });
}
