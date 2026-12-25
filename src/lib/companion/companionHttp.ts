/**
 * Authenticated requests to the companion server (helper) [ID: LIB-COMPANION-HTTP]
 */
import { CompanionRequestError, fetchInTime, type CompanionRequestInit } from './companionRequest';
import { getHelperBaseUrl, getHelperToken } from './companionSettings';

/** Absolute URL for a server path such as `/media?...`. */
export function companionUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${getHelperBaseUrl()}${path}`;
}

/** The server's words of a refused request: its `error`, or the `message` of a framework error. */
function reasonOf(body: unknown): string | undefined {
  const { error, message } = (body ?? {}) as { error?: unknown; message?: unknown };
  const reason = error || message;
  return typeof reason === 'string' ? reason : undefined;
}

/**
 * JSON request with the helper token. A refused one throws a `CompanionRequestError` with the
 * status, the server's `error` text and the answer's body. A text `body` is sent as JSON.
 */
export async function companionRequest<T>(
  path: string,
  init: CompanionRequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getHelperToken();
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  return fetchInTime(companionUrl(path), { ...init, headers }, async (res) => {
    const body = await res.json().catch((e: unknown) => {
      // Not JSON; an answer that broke off is a failure
      if (e instanceof SyntaxError) return null;
      throw e;
    });
    if (!res.ok) {
      const { code } = (body ?? {}) as { code?: unknown };
      throw new CompanionRequestError(
        res.status,
        reasonOf(body),
        `HTTP ${res.status}`,
        typeof code === 'string' ? code : undefined,
        body,
      );
    }
    return body as T;
  });
}

export const jsonBody = (method: string, value: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(value),
});
