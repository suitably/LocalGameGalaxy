import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import type { Context } from 'hono';

/** Room for the other fields and the separators of a multipart body. */
const FORM_OVERHEAD_BYTES = 1024 * 1024;

/**
 * Options for Hono's `bodyLimit`: refuses an upload above `maxBytes` before its body is read, so
 * it never fills the memory (#1533).
 */
export const uploadLimit = (maxBytes: number) => ({
  maxSize: maxBytes + FORM_OVERHEAD_BYTES,
  onError: (c: Context) => c.json({ error: 'File is too large' }, 413),
});

/**
 * Streams an uploaded file into a hidden temp file of `folder` and hands that to `place`, which
 * renames it to its final name. The scan skips the temp file, and it is gone afterwards.
 */
export async function storeUpload<T>(
  folder: string,
  file: File,
  place: (tempPath: string) => Promise<T>,
): Promise<T> {
  const tempPath = path.join(folder, `.upload-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    await pipeline(
      Readable.fromWeb(file.stream() as ReadableStream),
      fs.createWriteStream(tempPath, { flags: 'wx' }),
    );
    return await place(tempPath);
  } finally {
    await fs.promises.rm(tempPath, { force: true });
  }
}
