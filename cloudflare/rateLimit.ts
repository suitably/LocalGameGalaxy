/**
 * Request limits per client of the app worker [ID: CF-RATE-LIMIT]
 *
 * Uses Cloudflare's rate limiting bindings (`ratelimits` in wrangler.jsonc), which count per
 * Cloudflare location. The address is only the key of the counter; the worker stores nothing.
 */
export interface RateLimiter {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

/** The client's address; for IPv6 its /64, as one connection owns all addresses in it. */
function clientKey(request: Request): string {
  const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!address.includes(':')) return address;
  const groups = address.split('::')[0].split(':');
  return [...groups, '0', '0', '0', '0'].slice(0, 4).join(':');
}

/** Counts the request; false once its client is over the limit. Without the binding there is none. */
export async function withinLimit(
  limiter: RateLimiter | undefined,
  request: Request,
): Promise<boolean> {
  return !limiter || (await limiter.limit({ key: clientKey(request) })).success;
}
