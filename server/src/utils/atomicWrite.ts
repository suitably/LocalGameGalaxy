import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

/**
 * Replaces a file in one step: writes a temp file next to it and renames that onto the target. A
 * reader sees the old or the new content, and a crash or a full disk leaves the old file (#1745).
 * Returns the stats of the new file. `mode` limits who may read it (e.g. `0o600`).
 */
export async function writeFileAtomic(
  target: string,
  data: string,
  mode?: number,
): Promise<fs.Stats> {
  // `.tmp` at the end: no scan and no list of `.json` files takes a leftover for a stored file
  const temp = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.promises.writeFile(temp, data, { encoding: 'utf-8', flush: true, mode });
    const stats = await fs.promises.stat(temp);
    await fs.promises.rename(temp, target);
    return stats;
  } catch (e: unknown) {
    await fs.promises.rm(temp, { force: true });
    throw e;
  }
}

/**
 * Errors that mean "this file cannot be replaced here", not "the data could not be written". EINVAL:
 * a Flatpak or container does not know the file's group, so no other file can be given to it.
 */
export const NOT_REPLACEABLE = new Set(['EBUSY', 'EXDEV', 'EPERM', 'EACCES', 'EROFS', 'EINVAL']);

const errorCode = (e: unknown): string => (e as NodeJS.ErrnoException).code ?? '';

/** The file behind `file`: symbolic links are followed, also one whose target does not exist. */
async function linkedFile(file: string): Promise<string> {
  try {
    return await fs.promises.realpath(file);
  } catch (e) {
    if (errorCode(e) !== 'ENOENT') throw e;
    const link = await fs.promises.readlink(file).catch(() => null);
    return link === null ? file : path.resolve(path.dirname(file), link);
  }
}

/** Gives `temp` the group and mode of the file it replaces, and its owner where that is allowed. */
async function copyAccess(temp: string, current: fs.Stats): Promise<void> {
  const { uid, gid } = await fs.promises.stat(temp);
  if (uid !== current.uid || gid !== current.gid) {
    await fs.promises.chown(temp, current.uid, current.gid).catch(async (e: unknown) => {
      if (gid === current.gid) return;
      if (uid === current.uid) throw e;
      await fs.promises.chown(temp, uid, current.gid); // only root may give a file away
    });
  }
  const mode = current.mode & 0o777;
  if (((await fs.promises.stat(temp)).mode & 0o777) !== mode) await fs.promises.chmod(temp, mode);
}

/**
 * `writeFileAtomic` for a file of the user, which other programs edit too: its mode, its group and
 * a symbolic link stay. Where it cannot be replaced (folder not writable, file mounted alone, group
 * that cannot be kept), it is written in place; a full disk is an error and leaves the old file
 * (#2273).
 * @throws EACCES or EPERM for a file made read-only: a rename would replace it all the same
 */
export async function replaceUserFile(file: string, data: string): Promise<void> {
  const target = await linkedFile(file);
  const current = await fs.promises.stat(target).catch((e: unknown) => {
    if (errorCode(e) === 'ENOENT') return null;
    throw e;
  });
  if (current) await fs.promises.access(target, fs.constants.W_OK);
  // Hidden, so that no scan, ZIP or shared song takes it along; short, as the name of a song may
  // already be as long as a file name can be.
  const temp = path.join(path.dirname(target), `.${crypto.randomBytes(8).toString('hex')}.tmp`);
  try {
    await fs.promises.writeFile(temp, data, {
      encoding: 'utf-8',
      flag: 'wx',
      flush: true,
      mode: current ? current.mode & 0o777 : 0o666,
    });
    if (current) await copyAccess(temp, current);
    await fs.promises.rename(temp, target);
  } catch (e) {
    await fs.promises.rm(temp, { force: true }).catch(() => undefined);
    if (!NOT_REPLACEABLE.has(errorCode(e))) throw e;
    await fs.promises.writeFile(target, data, 'utf-8');
  }
}
