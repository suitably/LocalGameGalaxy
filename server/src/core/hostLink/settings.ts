/** Next to the room listener's UDP 47800. */
export const DEFAULT_HOST_LINK_PORT = 47801;

/**
 * The port for other hosts, or null when the owner switched it off (`HOST_LINK=off`).
 * `HOST_LINK_PORT` moves it; anything that is no port number gives the default.
 */
export function hostLinkPort(env: NodeJS.ProcessEnv = process.env): number | null {
  if (env.HOST_LINK === 'off') return null;
  const port = Number(env.HOST_LINK_PORT);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_HOST_LINK_PORT;
}
