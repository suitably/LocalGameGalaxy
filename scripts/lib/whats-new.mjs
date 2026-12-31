/**
 * User lines of changelog fragments (#1326): what the app shows under "What's New".
 * Pure functions; scripts/changelog.mjs does the I/O.
 *
 * A fragment may start with one line per app language, `en: …` and `de: …`. They go into
 * `src/lib/whatsNew/releases.json`, which the app bundles, and never into CHANGELOG.md; the rest of
 * the fragment never reaches the app. Until the release, a web build takes them from the fragments
 * (`virtual:unreleased-changes`, #2503).
 */

export const USER_LANGUAGES = ['en', 'de'];

/** Longest user line, counted without the `**` of a bold lead. */
export const USER_LINE_MAX = 120;

/** Releases kept in the app, about two months of daily ones; older ones are only in CHANGELOG.md. */
export const RELEASES_KEPT = 60;

const USER_LINE_RE = new RegExp(`^(${USER_LANGUAGES.join('|')}):\\s*(.*)$`);

/** What only developers understand. */
const DEVELOPER_TEXT = [
  [/`/, 'code in backticks'],
  [/#\d+/, 'an issue number'],
  [/\bADR\b/i, 'an ADR number'],
  [/https?:\/\/|\]\(/, 'a link'],
  [/\b[\w-]+\/[\w./-]+\.\w+\b|\b[\w-]+\.(?:tsx?|m?js|json|py|go|ya?ml|md)\b/i, 'a file name'],
];

/**
 * Splits a fragment into its user lines and the text for CHANGELOG.md.
 * @param {string} content
 * @returns {{ user: Array<{ lang: string, text: string }>, body: string }}
 */
export function splitUserLines(content) {
  const lines = content.replace(/\r\n/g, '\n').trim().split('\n');
  const user = [];
  while (lines.length) {
    const m = USER_LINE_RE.exec(lines[0]);
    if (!m) break;
    user.push({ lang: m[1], text: m[2].trim() });
    lines.shift();
  }
  return { user, body: lines.join('\n').trim() };
}

function validateUserLine({ lang, text }) {
  const errors = [];
  // the app only knows a bold lead: "**Lead:** rest"
  const plain = text.replace(/^\*\*([^*]+)\*\*/, '$1');
  if (!plain) errors.push(`"${lang}:" is empty`);
  if (plain.length > USER_LINE_MAX) {
    errors.push(`"${lang}:" has ${plain.length} characters, at most ${USER_LINE_MAX} are allowed`);
  }
  if (plain.includes('*')) errors.push(`"${lang}:" may only have one bold part, at its start`);
  for (const [re, what] of DEVELOPER_TEXT) {
    if (re.test(plain)) errors.push(`"${lang}:" contains ${what}; write it for players and hosts`);
  }
  return errors;
}

/** @returns {string[]} problems, empty when the fragment has valid user lines or none */
export function validateUserLines(content) {
  const { user, body } = splitUserLines(content);
  const errors = user.flatMap(validateUserLine);
  if (body.split('\n').some((line) => USER_LINE_RE.test(line))) {
    errors.push('user lines ("en:", "de:") must be the first lines, before the changelog text');
  }
  if (user.length === 0) return errors;
  for (const lang of USER_LANGUAGES) {
    const n = user.filter((u) => u.lang === lang).length;
    if (n !== 1) errors.push(`needs exactly one "${lang}:" line next to the other language`);
  }
  if (!body) errors.push('has only user lines; the text for CHANGELOG.md is missing');
  return errors;
}

/**
 * The user lines of fragments as the app lists them; a fragment without any is left out.
 * @param {Array<{ type?: string, content: string }>} fragments sorted by name
 */
export function userItems(fragments) {
  return fragments.flatMap((f) => {
    const { user } = splitUserLines(f.content);
    if (user.length === 0) return [];
    return [{ type: f.type, ...Object.fromEntries(user.map((u) => [u.lang, u.text])) }];
  });
}

/**
 * Puts a release in front of the app's list. A release without user lines is left out: the app
 * would have nothing to say about it.
 * @param {Array<{ version: string }>} releases newest first
 * @param {Array<{ type: string, content: string }>} fragments sorted by name
 */
export function addRelease(releases, fragments, version, date) {
  const items = userItems(fragments);
  const others = releases.filter((r) => r.version !== version);
  if (items.length === 0) return others;
  return [{ version, date, items }, ...others].slice(0, RELEASES_KEPT);
}
