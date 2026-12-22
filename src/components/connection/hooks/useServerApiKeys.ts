import { useEffect } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
} from '../../../lib/companion/companionSettings';

/** Capability flags of an API key (server `ApiKeyPermission`); older servers omit the tabletop ones. */
export interface ApiKeyPermissions {
  allowManagement: boolean;
  allowSongDeletion: boolean;
  allowSongEditing?: boolean;
  allowTabletopSaves?: boolean;
  allowTabletopTemplates?: boolean;
  allowTabletopGameDeletion?: boolean;
}

export interface ApiKey extends ApiKeyPermissions {
  id: string;
  name: string;
  token: string;
  createdAt: string;
}

type LoadStatus = 'idle' | 'loading' | 'loaded' | 'forbidden' | 'error';

type KeysResult = { status: 'loaded'; keys: ApiKey[] } | { status: 'forbidden' };

async function fetchKeyList(): Promise<KeysResult> {
  const helperUrl = getHelperUrl();
  const helperToken = getHelperToken();
  const cleanUrl = helperUrl.replace(/\/$/, '');
  const res = await fetch(`${cleanUrl}/api/config/apikeys`, {
    headers: { Authorization: `Bearer ${helperToken}` },
  });

  if (res.status === 403 || res.status === 401) {
    return { status: 'forbidden' };
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  }

  const data = await res.json();
  return { status: 'loaded', keys: Array.isArray(data) ? data : [] };
}

const NO_KEYS: ApiKey[] = [];

export function useServerApiKeys() {
  // Read on every render; `server_connection_updated` re-renders through `reload` (#846).
  const active = isHelperActive() && Boolean(getHelperToken());
  const keyList = useAsyncResource<KeysResult | null>(active ? fetchKeyList : null, null);
  const { reload: fetchApiKeys } = keyList;

  const apiKeys = keyList.data?.status === 'loaded' ? keyList.data.keys : NO_KEYS;
  const loadStatus: LoadStatus = !active
    ? 'idle'
    : keyList.loading
      ? 'loading'
      : keyList.error
        ? 'error'
        : (keyList.data?.status ?? 'idle');
  const error =
    loadStatus === 'error'
      ? keyList.error instanceof Error
        ? keyList.error.message
        : 'Unknown connection error'
      : '';

  const createKey = async (name: string, permissions: ApiKeyPermissions) => {
    const helperUrl = getHelperUrl();
    const helperToken = getHelperToken();
    if (!helperUrl || !helperToken) throw new Error('Missing URL or token');

    const cleanUrl = helperUrl.replace(/\/$/, '');
    const res = await fetch(`${cleanUrl}/api/config/apikeys`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${helperToken}`,
      },
      body: JSON.stringify({ name: name.trim(), ...permissions }),
    });

    if (!res.ok) throw new Error('Failed to create API key');
    await fetchApiKeys();
  };

  const updateKey = async (id: string, permissions: ApiKeyPermissions) => {
    const helperUrl = getHelperUrl();
    const helperToken = getHelperToken();
    if (!helperUrl || !helperToken) throw new Error('Missing URL or token');

    const cleanUrl = helperUrl.replace(/\/$/, '');
    const res = await fetch(`${cleanUrl}/api/config/apikeys/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${helperToken}`,
      },
      body: JSON.stringify(permissions),
    });

    if (!res.ok) throw new Error('Failed to update API key permissions');
    await fetchApiKeys();
  };

  const deleteKey = async (id: string) => {
    const helperUrl = getHelperUrl();
    const helperToken = getHelperToken();
    if (!helperUrl || !helperToken) throw new Error('Missing URL or token');

    const cleanUrl = helperUrl.replace(/\/$/, '');
    const res = await fetch(`${cleanUrl}/api/config/apikeys/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${helperToken}` },
    });

    if (!res.ok) throw new Error('Failed to delete API key');
    await fetchApiKeys();
  };

  useEffect(() => {
    const handleUpdate = () => fetchApiKeys();
    window.addEventListener('server_connection_updated', handleUpdate);
    return () => window.removeEventListener('server_connection_updated', handleUpdate);
  }, [fetchApiKeys]);

  return {
    apiKeys,
    loadStatus,
    error,
    fetchApiKeys,
    createKey,
    updateKey,
    deleteKey,
  };
}
