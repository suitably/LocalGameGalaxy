/**
 * Dropdown name rule: a screen reader only says what a MUI `Select` is for when the label is
 * connected to it. An `InputLabel` drawn next to it, or the `label` prop (which only cuts the
 * outline), does not name it. Pure string functions so they can be unit-tested; the wiring lives
 * in check-architecture.mjs.
 */
import { readBraces } from './button-shape.mjs';
import { readOpeningTagAttributes, topLevelAttributes } from './header-rules.mjs';
import { blankComments } from './import-specifiers.mjs';

/** `<Select`, also with a type argument (`<Select<string>`), or `<InputLabel`. */
const TAG = /<(Select|InputLabel)(?:<[^<>]*>)?(?=[\s/>])/g;

/**
 * Attributes with a value (an expression or a non-empty string) that connect a name. `aria-label`
 * and `aria-labelledby` of the `Select` itself are not among them: MUI puts them on the element
 * around the dropdown, which a screen reader does not name it after.
 */
const CONNECTS = {
  Select: /(?:^|\s)labelId\s*=\s*(?:\{|"[^"]|'[^'])/,
  InputLabel: /(?:^|\s)(?:id|htmlFor)\s*=\s*(?:\{|"[^"]|'[^'])/,
};

/** @returns {boolean} true when `inputProps={{ … }}` holds an `aria-label` (MUI drops `aria-labelledby`) */
function isNamedByInputProps(attrs) {
  const prop = /(?:^|\s)inputProps\s*=\s*(?=\{)/.exec(attrs);
  if (!prop) return false;
  const value = readBraces(attrs, prop.index + prop[0].length);
  return /['"]aria-label['"]\s*:/.test(value);
}

/** @returns {boolean} true for non-test `.tsx` files under src/ */
export function isSelectNameCheckedFile(relPath) {
  const p = relPath.replace(/\\/g, '/');
  return p.startsWith('src/') && p.endsWith('.tsx') && !/\.(test|spec)\.tsx$/.test(p);
}

/**
 * Finds `<Select>` elements without a name and `<InputLabel>` elements nothing can refer to. A
 * `{...spread}` of the element is assumed to carry the name. Whether `labelId` and `id` are the
 * same value is not checked.
 * @param {string} source
 * @returns {number[]} 1-based line numbers
 */
export function findUnnamedSelects(source) {
  const code = blankComments(source);
  const hits = [];
  for (const m of code.matchAll(TAG)) {
    const attrs = readOpeningTagAttributes(code, m.index + m[0].length);
    if (attrs === null) continue;
    const { text, spread } = topLevelAttributes(attrs);
    if (spread || CONNECTS[m[1]].test(text)) continue;
    if (m[1] === 'Select' && isNamedByInputProps(attrs)) continue;
    hits.push(code.slice(0, m.index).split('\n').length);
  }
  return hits;
}
