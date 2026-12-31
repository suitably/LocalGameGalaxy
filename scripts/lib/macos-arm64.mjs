/**
 * Which macOS arm64 files a release still waits for (#2297). GitHub often has no macOS arm64 runner
 * free, so a release is published without these files and `macos-arm64.yml` attaches them later.
 * Until then it carries the file of an earlier release under the same name, so that
 * releases/latest/download/… (setup screen, quick-install.sh) always leads to a file.
 *
 * Pure: takes release objects as the GitHub API lists them. Commands: scripts/macos-arm64.mjs.
 */

/** The Intel file shows that a release ships this download at all: see pendingFiles. */
const FILES = [
  { file: 'nexumia-server-macos-arm64.tar.gz', intel: 'nexumia-server-macos.tar.gz' },
  { file: 'nexumia-host-macos-arm64.dmg', intel: 'nexumia-host-macos.dmg' },
];

const RELEASE_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
const STAND_IN = /\(still from v\d+\.\d+\.\d+\)$/;

/** The label the release page shows instead of the file name; it also marks the file as a stand-in. */
export const standInLabel = (file, tag) => `${file} (still from ${tag})`;

/** An upload that broke off leaves an asset in the state "starter", which nobody can download. */
const findFile = (release, name) =>
  release.assets.find((asset) => asset.name === name && asset.state === 'uploaded');

const hasOwnFile = (release, name) => {
  const asset = findFile(release, name);
  return asset !== undefined && !STAND_IN.test(asset.label ?? '');
};

/**
 * The arm64 files a build for this release may put into it: missing or only stand-ins. Does not ask
 * for the Intel file, which a draft that is still being filled may get later (#2513).
 */
export const attachableFiles = (release) =>
  FILES.map(({ file }) => file).filter((file) => !hasOwnFile(release, file));

/** The arm64 files a complete release still owes: only those whose Intel file it ships. */
export const pendingFiles = (release) =>
  FILES.filter(({ file, intel }) => findFile(release, intel) && !hasOwnFile(release, file)).map(
    ({ file }) => file,
  );

function compareVersions(a, b) {
  const [left, right] = [a, b].map(({ tag_name }) => RELEASE_TAG.exec(tag_name).slice(1));
  const index = left.findIndex((part, i) => part !== right[i]);
  return index === -1 ? 0 : Number(left[index]) - Number(right[index]);
}

/** Published Nexumia releases, newest first; Ludus releases (`ludus-v*`) are not among them. */
const publishedReleases = (releases) =>
  releases
    .filter((r) => !r.draft && !r.prerelease && RELEASE_TAG.test(r.tag_name))
    .sort((a, b) => compareVersions(b, a));

export const newestRelease = (releases) => publishedReleases(releases)[0];

/**
 * For each arm64 file `release` has in no form: the last earlier release with a build of its own,
 * `from: undefined` when there is none.
 */
export function standInsFor(release, releases) {
  const earlier = publishedReleases(releases).filter((r) => compareVersions(r, release) < 0);
  return pendingFiles(release)
    .filter((file) => !findFile(release, file))
    .map((file) => ({ file, from: earlier.find((r) => hasOwnFile(r, file))?.tag_name }));
}
