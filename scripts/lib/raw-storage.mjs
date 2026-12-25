/**
 * Rule 2 of scripts/check-architecture.mjs: no `localStorage` / `sessionStorage` outside
 * src/lib/storage.ts [ID: SCRIPT-ARCH-STORAGE]
 *
 * Any mention of the identifier counts, so `window.localStorage?.getItem`, `localStorage['k']` and
 * `const ls = window.localStorage` are found too. ESLint (eslint.config.js) checks the same on the AST.
 */

/** Comment lines and trailing comments (`//` after whitespace, so URLs stay). */
const COMMENT = /^\s*(?:\/\/|\/?\*).*$|\s\/\/.*$/;

/** @returns {boolean} false for the storage library itself, tests and test helpers. */
export function isStorageCheckedFile(posixPath) {
  return (
    !/^src\/lib\/storage(?:Core)?\.ts$/.test(posixPath) &&
    !/\.(test|spec)\.tsx?$/.test(posixPath) &&
    !/\/(__tests__|testing)\//.test(posixPath)
  );
}

/** @returns {{line: number, snippet: string}[]} lines that name the raw storage globals */
export function findRawStorage(source) {
  return source.split('\n').flatMap((text, i) => {
    if (!/\b(?:local|session)Storage\b/.test(text.replace(COMMENT, ''))) return [];
    return [{ line: i + 1, snippet: text.trim() }];
  });
}
