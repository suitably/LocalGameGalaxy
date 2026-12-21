import type { Context } from 'hono';

/**
 * Parses the request body as a JSON object. A missing, malformed or non-object
 * body (arrays, strings, numbers, null) yields `{}` so each route answers with
 * its own validation result.
 */
export async function readJsonObject<T extends object = Record<string, unknown>>(
  c: Context,
): Promise<Partial<T>> {
  try {
    const parsed: unknown = await c.req.json();
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Partial<T>;
  } catch {
    return {};
  }
}
