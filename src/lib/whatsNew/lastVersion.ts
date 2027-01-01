/**
 * The version this device ran last, for the notice after an update [ID: LIB-LAST-VERSION]
 */
import { appVersion } from '../appVersion';
import { storage, STORAGE_KEYS } from '../storage';
import {
  compareVersions,
  hasNews,
  loadReleases,
  releasesSince,
  releaseVersion,
  type Release,
} from './releases';

interface LastVersion {
  /** Version whose update was handled last (notice shown or not needed). */
  version: string;
  /** Version before the last update with news: What's New starts after it. Null on a first install. */
  since: string | null;
}

/** Last release before the app kept its version: what a device with older data ran at least. */
export const FIRST_KEPT_VERSION = '1.5.0';

const isVersion = (v: unknown): v is string => typeof v === 'string' && releaseVersion(v) === v;
const isLastVersion = (v: unknown): v is LastVersion => {
  const record = v as LastVersion | null;
  return (
    typeof record === 'object' &&
    record !== null &&
    isVersion(record.version) &&
    (record.since === null || isVersion(record.since))
  );
};

const read = () => storage.getValidated(STORAGE_KEYS.APP_LAST_VERSION, isLastVersion, null);
const write = (record: LastVersion) => storage.setJson(STORAGE_KEYS.APP_LAST_VERSION, record);

/**
 * Call once at the start, before i18n has loaded: it stores the language on the first visit, so
 * without a language this is a first install, which gets no notice. Also covers a guest whose first
 * page is an invite link and who sees the hub weeks later.
 */
export function rememberFirstVersion(installed = appVersion()): void {
  const current = releaseVersion(installed);
  if (!current || read()) return;
  const usedBefore = !!(
    storage.get(STORAGE_KEYS.LANGUAGE) || storage.get(STORAGE_KEYS.LANGUAGE_LEGACY)
  );
  write({ version: usedBefore ? FIRST_KEPT_VERSION : current, since: null });
}

/**
 * The version to announce, or null. Marks the update as handled, so it is announced once.
 * `isCurrent` is asked after loading: a caller that is gone by then leaves the update for next time.
 */
export async function takeUpdate(
  isCurrent: () => boolean = () => true,
  installed = appVersion(),
  load: () => Promise<Release[]> = loadReleases,
): Promise<string | null> {
  const current = releaseVersion(installed);
  if (!current || read()?.version === current) return null;
  const releases = await load();
  const last = read();
  if (!isCurrent() || last?.version === current) return null;
  if (!last || compareVersions(current, last.version) < 0) {
    write({ version: current, since: null });
    return null;
  }
  const news = hasNews(releasesSince(releases, last.version));
  write({ version: current, since: news ? last.version : last.since });
  return news ? current : null;
}

/** What's New shows every release after this version; null: only the newest. */
export const whatsNewSince = (): string | null => read()?.since ?? null;
