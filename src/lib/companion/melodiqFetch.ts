import { requestViaPhoneHost, waitForPhoneHostConnection } from './phoneHostLink';
import { getHelperToken, getHelperUrl } from './companionSettings';

export const melodiqFetchDirect = async <T = any>(
  path: string,
  options: RequestInit = {},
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

  const res = await fetch(`${cleanBaseUrl}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || 'API Request Failed');
  }
  return data;
};

export const melodiqFetch = async <T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> => {
  const isClient = new URLSearchParams(window.location.search).get('role') === 'client';

  if (isClient) {
    // Wait until the WebRTC connection is established before sending the request
    await waitForPhoneHostConnection();
    return requestViaPhoneHost(path, options) as Promise<T>;
  }

  return melodiqFetchDirect(path, options);
};
