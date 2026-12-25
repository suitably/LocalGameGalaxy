/**
 * Release of this server. `package.json` lies next to `dist/` in every install (Docker, Flatpak,
 * checkout) and outside `rootDir`, so it is required, not imported; esbuild puts it into the
 * single-file binaries.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const SERVER_VERSION = (require('../../package.json') as { version: string }).version;
