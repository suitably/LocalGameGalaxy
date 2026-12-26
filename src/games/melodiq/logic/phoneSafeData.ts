/**
 * Keeps the host's companion key on the host [ID: LOGIC-MELODIQ-PHONE-SAFE-DATA] (#1735)
 *
 * The companion server puts the caller's key into every media URL (`/media?path=…&token=…`). On
 * the host that is its own key, which may manage the server, so no such URL may reach a phone.
 */

/** A URL, absolute or server-relative, with a `token` parameter. */
const URL_WITH_KEY = /^(https?:\/\/|\/)\S*[?&]token=/i;

export const carriesCompanionKey = (value: unknown): boolean =>
  typeof value === 'string' && URL_WITH_KEY.test(value);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

/**
 * A copy of `data` without the URLs that carry a key, at any depth: the field is left out, a list
 * loses the entry. Everything else stays, also objects that are no plain data (files, handles).
 */
export function withoutCompanionKeys<T>(data: T): T {
  if (Array.isArray(data)) {
    return data
      .filter((entry) => !carriesCompanionKey(entry))
      .map((entry: unknown) => withoutCompanionKeys(entry)) as T;
  }
  if (!isPlainObject(data)) return data;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, value]) => !carriesCompanionKey(value))
      .map(([key, value]) => [key, withoutCompanionKeys(value)]),
  ) as T;
}
