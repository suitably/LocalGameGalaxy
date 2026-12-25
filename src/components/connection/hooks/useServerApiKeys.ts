import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { companionRequest, jsonBody } from '../../../lib/companion/companionHttp';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
} from '../../../lib/companion/companionSettings';
import { onServerConnectionChanged } from '../../../lib/companion/companionSettingsEvents';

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
  const { t } = useTranslation();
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
      ? companionErrorText(t, keyList.error, t('server.admin.error_unknown_connection'))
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
    return onServerConnectionChanged(handleUpdate);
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
