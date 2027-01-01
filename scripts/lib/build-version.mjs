/** Names a web build, for `vite.config.ts` (#2502; docs/tech/deployment.md §2). */
import { execFileSync } from 'node:child_process';

/** Output of a git command, or null: no git, no repository, no such tag. */
function git(root, ...args) {
  try {
    const stdio = ['ignore', 'pipe', 'ignore'];
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio }).trim();
  } catch {
    return null;
  }
}

/**
 * Commits on the main line since the tag of the release. 0 on the tag itself and when the tag cannot
 * be reached from here, as in a checkout without history.
 * @param {string} root
 * @param {string} version of the last release, without `v`
 */
function commitsSince(root, version) {
  const tag = `v${version}`;
  // `v1.6.0-57-g21877518`; a squash merge is one commit, a pull request's merge commit one more
  const found = git(root, 'describe', '--tags', '--long', '--first-parent', '--match', tag);
  return Number(found?.slice(tag.length + 1).split('-')[0] ?? 0);
}

/**
 * `1.6.0+57 (21877518)`; without the tag or the commit the part is missing.
 * @param {string} root
 * @param {string} version
 * @param {string} [commit] full hash
 */
export function buildVersion(root, version, commit) {
  const count = commitsSince(root, version);
  return `${version}${count ? `+${count}` : ''}${commit ? ` (${commit.slice(0, 8)})` : ''}`;
}

/**
 * Time of the commit that is built (ISO 8601), so the same commit gives the same build; '' without git.
 * @param {string} root
 */
export const buildDate = (root) => git(root, 'show', '-s', '--format=%cI', 'HEAD') ?? '';
