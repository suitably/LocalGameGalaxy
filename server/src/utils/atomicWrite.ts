import fs from 'node:fs';
import crypto from 'node:crypto';

/**
 * Replaces a file in one step: writes a temp file next to it and renames that onto the target. A
 * reader sees the old or the new content, and a crash or a full disk leaves the old file (#1745).
 * Returns the stats of the new file.
 */
export async function writeFileAtomic(target: string, data: string): Promise<fs.Stats> {
  // `.tmp` at the end: no scan and no list of `.json` files takes a leftover for a stored file
  const temp = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.promises.writeFile(temp, data, { encoding: 'utf-8', flush: true });
    const stats = await fs.promises.stat(temp);
    await fs.promises.rename(temp, target);
    return stats;
  } catch (e: unknown) {
    await fs.promises.rm(temp, { force: true });
    throw e;
  }
}
