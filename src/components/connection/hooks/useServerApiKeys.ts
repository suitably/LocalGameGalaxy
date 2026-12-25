import { useEffect } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { companionRequest, jsonBody } from '../../../lib/companion/companionHttp';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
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

const KEYS_PATH = '/api/config/apikeys';

async function fetchKeyList(): Promise<KeysResult> {
  try {
    const data = await companionRequest<unknown>(KEYS_PATH);
    return { status: 'loaded', keys: Array.isArray(data) ? (data as ApiKey[]) : [] };
  } catch (e) {
    if (e instanceof CompanionRequestError && (e.status === 401 || e.status === 403)) {
      return { status: 'forbidden' };
    }
    throw e;
  }
}

/** The stored connection is incomplete, e.g. removed while the dialog was open. */
function assertConnected(): void {
  if (!getHelperUrl() || !getHelperToken()) throw new Error('Missing URL or token');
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

  const change = async (path: string, init: RequestInit) => {
    assertConnected();
    await companionRequest(path, init);
    await fetchApiKeys();
  };

  const createKey = (name: string, permissions: ApiKeyPermissions) =>
    change(KEYS_PATH, jsonBody('POST', { name: name.trim(), ...permissions }));

  const updateKey = (id: string, permissions: ApiKeyPermissions) =>
    change(`${KEYS_PATH}/${id}`, jsonBody('PUT', permissions));

  const deleteKey = (id: string) => change(`${KEYS_PATH}/${id}`, { method: 'DELETE' });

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
