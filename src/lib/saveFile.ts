/**
 * Saving a file of the user [ID: LIB-SAVE-FILE]
 *
 * A browser downloads it. The Android app's WebView has no downloads: there Android asks for the
 * place (`SaveFilePlugin.java`).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

interface SaveFilePlugin {
  /** Lets the user choose where; without `uri` they did not want to. */
  create(options: { name: string }): Promise<{ uri?: string }>;
  /** Writes the next piece (Base64) of the file; the first one empties it, the last one closes it. */
  write(options: { uri: string; data: string; isFirst: boolean; isLast: boolean }): Promise<void>;
}

const SaveFile = registerPlugin<SaveFilePlugin>('SaveFile');

/** What goes to Android at once: a song folder as one Base64 text would not fit into memory. */
export const PIECE_BYTES = 1024 * 1024;

/** Whether links that download do nothing here, so that the file has to go through `saveFile`. */
export const lacksDownloads = (): boolean => Capacitor.isNativePlatform();

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const toBase64 = (piece: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read'));
    reader.readAsDataURL(piece);
  });

/**
 * Saves a file, in the browser and in the Android app. False when the user did not choose a place;
 * rejects when saving is not possible.
 */
export async function saveFile(name: string, blob: Blob): Promise<boolean> {
  if (!lacksDownloads()) {
    download(name, blob);
    return true;
  }
  const { uri } = await SaveFile.create({ name });
  if (!uri) return false;
  let start = 0;
  // An empty file has one piece as well
  do {
    const end = start + PIECE_BYTES;
    const data = await toBase64(blob.slice(start, end));
    await SaveFile.write({ uri, data, isFirst: start === 0, isLast: end >= blob.size });
    start = end;
  } while (start < blob.size);
  return true;
}

/** `saveFile` for a text. */
export const saveTextFile = (name: string, text: string, type: string): Promise<boolean> =>
  saveFile(name, new Blob([text], { type }));
