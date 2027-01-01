import fs from 'node:fs';
import crypto from 'node:crypto';

/**
 * SHA-256 of a regular file's content, hex; reads the file as a stream, and no further than the
 * size it had: a device or pipe would never end.
 */
export async function hashFile(filePath: string, signal?: AbortSignal): Promise<string> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) throw new Error('Not a regular file.');
  const hash = crypto.createHash('sha256');
  if (stat.size > 0) {
    for await (const chunk of fs.createReadStream(filePath, { end: stat.size - 1 })) {
      signal?.throwIfAborted();
      hash.update(chunk as Buffer);
    }
  }
  signal?.throwIfAborted();
  return hash.digest('hex');
}
