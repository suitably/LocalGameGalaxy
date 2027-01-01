/**
 * Saving a text as a file of the user [ID: LIB-SAVE-TEXT-FILE]
 *
 * A browser downloads it. The Android app's WebView has no downloads: there Android asks for the
 * place (`TextFilePlugin.java`).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

interface TextFilePlugin {
  /** Lets the user choose where; without `uri` they did not want to. */
  create(options: { name: string }): Promise<{ uri?: string }>;
  write(options: { uri: string; text: string }): Promise<void>;
}

const TextFile = registerPlugin<TextFilePlugin>('TextFile');

/** Offers a text file for download; does nothing in the Android app. */
export function downloadTextFile(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves a text file, in the browser and in the Android app. Rejects when that is not possible. */
export async function saveTextFile(name: string, text: string, type: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return downloadTextFile(name, text, type);
  const { uri } = await TextFile.create({ name });
  if (uri) await TextFile.write({ uri, text });
}
