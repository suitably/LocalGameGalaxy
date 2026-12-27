/**
 * The songs folder of the app as directory and file handles [ID: LIB-DEVICE-SONGS-DIRECTORY]
 *
 * The same shape as a folder opened in a browser (File System Access), as far as Melodiq reads
 * one, so its folder scan, playback and TV transfer work with songs on the device too.
 */
import { SongStore, storedFileUrl, type StoredFile } from './songStorePlugin';

/** MIME types the page needs to play or show a file; Capacitor's file server guesses the rest. */
const TYPES: Record<string, string> = {
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
};

/** Where the page finds the file behind a handle, and when it was written. */
interface StoredFileAddress {
  url: string;
  modified: number;
}

const addresses = new WeakMap<FileSystemFileHandle, StoredFileAddress>();

/** Address of a handle from `openDeviceDirectory`; it stays valid, unlike a Blob URL. */
export const storedFileAddress = (handle: FileSystemFileHandle): StoredFileAddress | undefined =>
  addresses.get(handle);

function fileHandle(name: string, url: string, modified: number): FileSystemFileHandle {
  const getFile = async (): Promise<File> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Stored file not readable: ${name}`);
    const type = TYPES[name.split('.').pop()?.toLowerCase() ?? ''];
    return new File([await res.arrayBuffer()], name, { type, lastModified: modified });
  };
  const handle: Partial<FileSystemFileHandle> = { kind: 'file', name, getFile };
  addresses.set(handle as FileSystemFileHandle, { url, modified });
  return handle as FileSystemFileHandle;
}

type Entry = FileSystemDirectoryHandle | FileSystemFileHandle;

function directoryHandle(name: string, entries: Map<string, Entry>): FileSystemDirectoryHandle {
  return {
    kind: 'directory',
    name,
    async *entries() {
      yield* entries;
    },
  } as Partial<FileSystemDirectoryHandle> as FileSystemDirectoryHandle;
}

/** Builds the tree; `urlOf` gives the address of a file. */
export function directoryOf(
  files: readonly StoredFile[],
  urlOf: (path: string) => string,
): FileSystemDirectoryHandle {
  const root = new Map<string, Entry>();
  const folders = new Map<string, Map<string, Entry>>([['', root]]);
  const folderAt = (path: string): Map<string, Entry> => {
    const known = folders.get(path);
    if (known) return known;
    const cut = path.lastIndexOf('/');
    const entries = new Map<string, Entry>();
    folders.set(path, entries);
    const name = path.slice(cut + 1);
    folderAt(cut < 0 ? '' : path.slice(0, cut)).set(name, directoryHandle(name, entries));
    return entries;
  };
  for (const { path, modified } of files) {
    const cut = path.lastIndexOf('/');
    const name = path.slice(cut + 1);
    folderAt(cut < 0 ? '' : path.slice(0, cut)).set(name, fileHandle(name, urlOf(path), modified));
  }
  return directoryHandle('', root);
}

export async function openDeviceDirectory(): Promise<FileSystemDirectoryHandle> {
  const { root, files } = await SongStore.list();
  return directoryOf(files, (path) => storedFileUrl(root, path));
}
