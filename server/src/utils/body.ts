import type { Context } from 'hono';

const isJsonObject = (value: unknown): value is object =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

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
    return isJsonObject(parsed) ? (parsed as Partial<T>) : {};
  } catch {
    return {};
  }
}

/**
 * Parses the request body of a route that takes one JSON object or a list of them.
 * Entries that are not objects are skipped; a missing, malformed or other body yields `[]`.
 * The fields are not checked: the route validates them.
 */
export async function readJsonObjectList<T extends object>(c: Context): Promise<T[]> {
  const parsed: unknown = await c.req.json().catch(() => null);
  const list: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
  return list.filter(isJsonObject) as T[];
}
