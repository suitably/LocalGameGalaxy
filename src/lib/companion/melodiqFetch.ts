import { requestViaPhoneHost, waitForPhoneHostConnection } from './phoneHostLink';
import { getHelperToken, getHelperUrl } from './companionSettings';
import { CompanionRequestError, fetchInTime, type CompanionRequestInit } from './companionRequest';

export const melodiqFetchDirect = async <T = any>(
  path: string,
  options: CompanionRequestInit = {},
): Promise<T> => {
  const baseUrl = getHelperUrl();
  const token = getHelperToken();
  const cleanBaseUrl = baseUrl.replace(/\/$/, '');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return fetchInTime(`${cleanBaseUrl}${path}`, { ...options, headers }, async (res) => {
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }

    if (!res.ok) {
      const reason = data?.error || data?.message;
      throw new CompanionRequestError(res.status, reason, undefined, data?.code);
    }
    return data;
  });
};

export const melodiqFetch = async <T = any>(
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

  return melodiqFetchDirect(path, options);
};
