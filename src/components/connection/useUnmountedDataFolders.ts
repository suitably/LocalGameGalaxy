import { companionConnection } from '../../lib/companion/companionSettings';
import { companionRequest } from '../../lib/companion/companionHttp';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import type { DataFolder, DataFolderCheckResponse, DataFolderKind } from './serverConfigTypes';

/** Unmounted folders of the response, limited to `kinds` (all when empty). */
export function pickUnmounted(
  res: DataFolderCheckResponse | null | undefined,
  kinds: readonly DataFolderKind[] = [],
): DataFolder[] {
  const folders = Array.isArray(res?.unmounted) ? res.unmounted : [];
  return kinds.length === 0 ? folders : folders.filter((f) => kinds.includes(f.kind));
}

/** An older server has no such route: then nothing is reported. */
const loadDataFolderCheck = (): Promise<DataFolderCheckResponse | null> =>
  companionRequest<DataFolderCheckResponse>('/api/config/data-folders').catch(() => null);

/**
 * Server data folders of the given kinds that are not on a Docker volume (#942); checked once
 * per mount (give the component a new `key` to check again). Empty without a server.
 */
export function useUnmountedDataFolders(kinds: readonly DataFolderKind[] = []): DataFolder[] {
  const { data } = useAsyncResource(companionConnection() ? loadDataFolderCheck : null, null);
  return pickUnmounted(data, kinds);
}
