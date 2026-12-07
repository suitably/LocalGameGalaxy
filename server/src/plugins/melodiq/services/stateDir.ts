import fs from 'node:fs';
import path from 'node:path';

/** Where the melodiq plugin keeps its state files: next to `CONFIG_PATH`, else `/app/config` (Docker), else cwd. */
export const melodiqStateDir = (): string => {
  if (process.env.CONFIG_PATH) return path.dirname(path.resolve(process.env.CONFIG_PATH));
  if (fs.existsSync('/app/config') && fs.statSync('/app/config').isDirectory())
    return '/app/config';
  return process.cwd();
};
