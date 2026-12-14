/**
 * One-time server pairing [ID: LIB-COMPANION-PAIRING]
 *
 * On start the Nexumia server prints (and on first start opens) a link
 * `/settings/connectivity?pair=<serverUrl>&code=<one-time code>`. The app trades the code for
 * an API key via `POST /api/pair` and stores URL and key, so nobody copies the token by hand.
 */
import { setHelperActive, setHelperToken, setHelperUrl } from './companionSettings';
import { notifyCompanionSettingsChanged } from './companionSettingsEvents';

export interface PairingRequest {
  serverUrl: string;
  code: string;
}

export type PairingResult =
  | { status: 'paired'; token: string }
  | { status: 'invalid' }
  | { status: 'rate_limited' }
  | { status: 'unreachable' };

/** URL query keys of the pairing link. */
export const PAIRING_PARAMS = ['pair', 'code'] as const;

/** Reads a pairing link; null unless both keys are present and the server URL is http(s). */
export function parsePairingParams(params: URLSearchParams): PairingRequest | null {
  const rawUrl = params.get('pair')?.trim();
  const code = params.get('code')?.trim();
  if (!rawUrl || !code) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return { serverUrl: url.origin, code };
  } catch {
    return null;
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * True for a server on this very device. Such a link is paired without asking: its code only
 * works on the user's own server, so it cannot point the app at somebody else's.
 */
export function isLoopbackUrl(serverUrl: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(serverUrl).hostname);
  } catch {
    return false;
  }
}

/** Whether `token` is a key the server accepts (so a pairing link needs no new key). Never throws. */
export async function hasValidKey(
  serverUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetchImpl(`${serverUrl}/api/status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * True when an https page talks to a plain-http server that is not loopback: browsers block
 * that as mixed content, so the user needs an https URL (tunnel) or the app over http.
 */
export function isMixedContentBlocked(serverUrl: string, pageProtocol: string): boolean {
  try {
    const url = new URL(serverUrl);
    return (
      pageProtocol === 'https:' && url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * What to do with a pairing link: nothing when this device already holds a key the server
 * accepts, pair at once for a server on this device, otherwise ask the user first.
 */
export type PairingPlan = 'already_paired' | 'auto' | 'confirm';

const sameServer = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

export async function planPairing(
  request: PairingRequest,
  stored: { url: string; token: string },
  fetchImpl: typeof fetch = fetch,
): Promise<PairingPlan> {
  if (
    sameServer(stored.url, request.serverUrl) &&
    (await hasValidKey(request.serverUrl, stored.token, fetchImpl))
  ) {
    return 'already_paired';
  }
  return isLoopbackUrl(request.serverUrl) ? 'auto' : 'confirm';
}

/** Trades the one-time code for an API key. Never throws. */
export async function redeemPairingCode(
  { serverUrl, code }: PairingRequest,
  deviceName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PairingResult> {
  let res: Response;
  try {
    res = await fetchImpl(`${serverUrl}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name: deviceName }),
    });
  } catch {
    return { status: 'unreachable' };
  }
  if (res.status === 429) return { status: 'rate_limited' };
  if (!res.ok) return { status: 'invalid' };
  const body = (await res.json().catch(() => null)) as { token?: unknown } | null;
  return typeof body?.token === 'string' && body.token
    ? { status: 'paired', token: body.token }
    : { status: 'invalid' };
}

/** Stores the paired server as this device's companion connection and tells open views. */
export function applyPairing(serverUrl: string, token: string): void {
  setHelperUrl(serverUrl);
  setHelperToken(token);
  setHelperActive(true);
  window.dispatchEvent(new Event('server_connection_updated'));
  notifyCompanionSettingsChanged();
}

/** Short label for the API key the server creates, e.g. "Chrome on Windows". */
export function describeDevice(userAgent: string): string {
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser';
  const os = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/.test(userAgent)
      ? 'iOS'
      : /Win/.test(userAgent)
        ? 'Windows'
        : /Mac/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}
