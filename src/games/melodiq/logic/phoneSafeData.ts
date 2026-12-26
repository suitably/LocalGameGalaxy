/**
 * Keeps the host's companion key on the host [ID: LOGIC-MELODIQ-PHONE-SAFE-DATA] (#1735)
 *
 * The companion server puts the caller's key into every media URL (`/media?path=…&token=…`). On
 * the host that is its own key, which may manage the server, so no such URL may reach a phone
 * or a TV screen (`tvSongData.ts`, #2159).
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
 * A copy of `data` with every text at any depth passed through `map`: for `undefined` the field is
 * left out, a list loses the entry. Objects that are no plain data (files, handles) stay as they are.
 */
export function mapTexts<T>(data: T, map: (text: string) => string | undefined): T {
  const mapped = (value: unknown) =>
    typeof value === 'string' ? map(value) : mapTexts(value, map);
  const isDropped = (value: unknown) => typeof value === 'string' && map(value) === undefined;
  if (Array.isArray(data)) return data.filter((entry) => !isDropped(entry)).map(mapped) as T;
  if (!isPlainObject(data)) return data;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, value]) => !isDropped(value))
      .map(([key, value]) => [key, mapped(value)]),
  ) as T;
}

/** A copy of `data` without the URLs that carry a key, at any depth (`mapTexts`). */
export const withoutCompanionKeys = <T>(data: T): T =>
  mapTexts(data, (text) => (carriesCompanionKey(text) ? undefined : text));
