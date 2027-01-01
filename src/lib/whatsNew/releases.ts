/**
 * What changed per release, in words for players and hosts [ID: LIB-WHATS-NEW]
 *
 * The data is `releases.json`, written by `scripts/changelog.mjs` from the user lines of the changelog
 * fragments (changelog.d/README.md). The web app goes live with every merge, so the lines no release
 * has collected yet come from the build itself (#2503). Pure functions apart from the two `load…`.
 */
export type ReleaseItemType = 'added' | 'changed' | 'deprecated' | 'removed' | 'fixed' | 'security';

export interface ReleaseItem {
  type: ReleaseItemType;
  en: string;
  de: string;
}

export interface Release {
  version: string;
  /** `YYYY-MM-DD` */
  date: string;
  items: ReleaseItem[];
}

/** Highlights per release; the rest is folded. */
const HIGHLIGHT_LIMIT = 3;

const TYPE_ORDER: readonly ReleaseItemType[] = [
  'added',
  'changed',
  'deprecated',
  'removed',
  'fixed',
  'security',
];
const FIX_TYPES: readonly ReleaseItemType[] = ['fixed', 'security'];

/** Own chunk: only needed after an update and for the sheet. Newest release first. */
export const loadReleases = async (): Promise<Release[]> =>
  (await import('./releases.json')).default as Release[];

/** What this build has on top of its release; empty in a release build. */
export const loadUnreleased = async (): Promise<ReleaseItem[]> =>
  (await import('virtual:unreleased-changes')).default;

/** `1.6.0+57 (ab12cd34)` → `1.6.0`; null when it does not start with a version. */
export const releaseVersion = (appVersion: string): string | null =>
  /^\d+\.\d+\.\d+/.exec(appVersion)?.[0] ?? null;

/** Positive when `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
}

/** `1.6.0` → `1.6`, `1.6.2` stays. */
export const shortVersion = (version: string): string => version.replace(/\.0$/, '');

export const releasesSince = (releases: readonly Release[], version: string): Release[] =>
  releases.filter((r) => compareVersions(r.version, version) > 0);

/** False when there is nothing to tell but fixes. */
export const hasNews = (releases: readonly Release[]): boolean =>
  releases.some((r) => r.items.some((item) => !FIX_TYPES.includes(item.type)));

/** New things first, then changes, then fixes; the first three are the highlights. */
export function splitHighlights(items: readonly ReleaseItem[]): {
  top: ReleaseItem[];
  rest: ReleaseItem[];
} {
  const sorted = [...items].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
  return { top: sorted.slice(0, HIGHLIGHT_LIMIT), rest: sorted.slice(HIGHLIGHT_LIMIT) };
}

/** `**Lead:** rest` → both parts; a line without a bold start has no lead. */
export function splitLead(text: string): { lead: string; rest: string } {
  const m = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(text);
  return m ? { lead: m[1], rest: m[2] } : { lead: '', rest: text };
}

/**
 * The releases the sheet opens with and the older ones behind a button: everything newer than
 * `since`, or just the newest release when nothing is.
 */
export function splitForSheet(
  releases: readonly Release[],
  since: string | null,
): { shown: Release[]; earlier: Release[] } {
  const count = since ? releasesSince(releases, since).length : 0;
  const shown = Math.max(count, 1);
  return { shown: releases.slice(0, shown), earlier: releases.slice(shown) };
}
