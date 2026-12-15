import { PUBLIC_APP_URL } from './publicAppUrl';

/** True when `hostname` serves the worker itself (production, workers.dev previews). */
export const isWorkerHost = (hostname: string): boolean =>
  hostname === 'nexumia.de' ||
  hostname.endsWith('.nexumia.de') ||
  hostname.endsWith('.workers.dev');

/**
 * Origin of the hosted worker API (`/api/drawpot`, `/api/turn`). The hosted site calls its own
 * origin (so PR previews use their own worker); the Android app, `npm run dev` and self-hosted
 * copies call the public site, unless `override` names another origin.
 */
export function hostedApiOrigin(override?: string): string {
  if (override) return override.replace(/\/+$/, '');
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    isWorkerHost(window.location.hostname)
  )
    return window.location.origin;
  return PUBLIC_APP_URL;
}
