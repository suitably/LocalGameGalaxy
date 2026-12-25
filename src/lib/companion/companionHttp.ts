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

/** JSON request with the helper token; throws the server's `error` text on failure. */
export async function companionRequest<T>(
  path: string,
  init: CompanionRequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getHelperToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetchInTime(companionUrl(path), { ...init, headers }, async (res) => {
    const body = await res.json().catch((e: unknown) => {
      // Not JSON; an answer that broke off is a failure
      if (e instanceof SyntaxError) return null;
      throw e;
    });
    if (!res.ok) {
      const reason = (body as { error?: string } | null)?.error;
      throw new CompanionRequestError(res.status, reason, `HTTP ${res.status}`);
    }
    return body as T;
  });
}

export const jsonBody = (method: string, value: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(value),
});
