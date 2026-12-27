/**
 * Melodiq's requests to the companion server: straight to it, or on a phone client through its
 * host [ID: LIB-MELODIQ-FETCH]
 */
import { answerOnDevice } from '../../../lib/deviceSongs';
import { companionRequest } from '../../../lib/companion/companionHttp';
import { type CompanionRequestInit } from '../../../lib/companion/companionRequest';
import {
  requestViaPhoneHost,
  waitForPhoneHostConnection,
} from '../../../lib/companion/phoneHostLink';

/**
 * A request from this device to its own companion server, or answered by the Android app when it
 * hosts songs itself. Only server paths: the host passes on
 * what a phone asks for, and an absolute URL would take the token elsewhere.
 */
export const melodiqFetchDirect = async <T = unknown>(
  path: string,
  options: CompanionRequestInit = {},
): Promise<T> => {
  if (!path.startsWith('/')) throw new Error(`Not a server path: ${path}`);
  const answer = answerOnDevice(path, options) as Promise<T> | null;
  return answer ?? companionRequest<T>(path, options);
};

export const melodiqFetch = async <T = unknown>(
  path: string,
  options: CompanionRequestInit = {},
): Promise<T> => {
  const isClient = new URLSearchParams(window.location.search).get('role') === 'client';

  if (isClient) {
    // The host applies `timeoutMs`; the link has its own, longer limit, as answers queue on it.
    // Wait until the WebRTC connection is established before sending the request
    await waitForPhoneHostConnection();
    return requestViaPhoneHost(path, options) as Promise<T>;
  }

  return melodiqFetchDirect<T>(path, options);
};
