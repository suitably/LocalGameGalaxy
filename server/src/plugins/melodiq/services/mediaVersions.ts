import fs from 'node:fs';

/**
 * Browsers keep `/media` files for a week without asking again, so the URL has to change with the
 * content: a download or upload can replace a file under its old name (#1321).
 * [ID: SERVER-MELODIQ-MEDIA-VERSIONS]
 */

/** When each file last changed on this disk, by path; links and missing files are left out. */
export async function readMediaVersions(files: (string | null)[]): Promise<Record<string, number>> {
  const versions: Record<string, number> = {};
  await Promise.all(
    [...new Set(files)].map(async (file) => {
      if (!file || /^https?:\/\//i.test(file)) return;
      const stat = await fs.promises.stat(file).catch(() => null);
      // not mtime: a tool may set that to the date of the source
      if (stat) versions[file] = Math.round(stat.ctimeMs);
    }),
  );
  return versions;
}
