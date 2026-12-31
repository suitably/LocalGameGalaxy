import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { hashFile } from '../hash';
import { partPath } from '../pullPlan';
import type { ProcessFile } from './types';

export type ReceiveResult = 'ok' | 'too_large' | 'damaged';

/**
 * Writes one announced file into the staging folder. It gets its name only when size and SHA-256
 * match; more bytes than announced end the upload.
 */
export async function receiveFile(
  staging: string,
  file: ProcessFile,
  body: ReadableStream<Uint8Array> | null,
): Promise<ReceiveResult> {
  await fs.promises.mkdir(staging, { recursive: true });
  const target = path.join(staging, file.name);
  const part = partPath(target);
  let bytes = 0;
  let tooLarge = false;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      tooLarge = bytes > file.size;
      done(tooLarge ? new Error('too large') : null, tooLarge ? undefined : chunk);
    },
  });
  try {
    const source = body
      ? Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0])
      : Readable.from([]);
    await pipeline(source, limit, fs.createWriteStream(part));
    if (bytes !== file.size || (await hashFile(part)) !== file.sha256) return 'damaged';
    await fs.promises.rename(part, target);
    return 'ok';
  } catch (e: unknown) {
    if (tooLarge) return 'too_large';
    throw e;
  } finally {
    await fs.promises.rm(part, { force: true });
  }
}

/** The announced files that are not in the staging folder yet. */
export const missingFiles = (staging: string, files: ProcessFile[]): string[] =>
  files.filter((f) => !fs.existsSync(path.join(staging, f.name))).map((f) => f.name);
