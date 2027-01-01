import fs from 'node:fs';
import path from 'node:path';

/** The folder for state files of the core and the plugins: next to `CONFIG_PATH`, else `/app/config` (Docker), else cwd. */
export const serverStateDir = (): string => {
  if (process.env.CONFIG_PATH) return path.dirname(path.resolve(process.env.CONFIG_PATH));
  if (fs.existsSync('/app/config') && fs.statSync('/app/config').isDirectory())
    return '/app/config';
  return process.cwd();
};
