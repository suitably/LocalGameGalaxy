/**
 * Pill button rule (DESIGN.md §5): the theme gives every button 12px corners, so no `Button`,
 * `ToggleButton` or `ToggleButtonGroup` draws itself fully round. Round icon buttons, chips and
 * search fields are other components and stay out of it.
 * Pure string functions so they can be unit-tested; the wiring lives in check-architecture.mjs.
 */
import { readOpeningTagAttributes } from './header-rules.mjs';
import { blankComments } from './import-specifiers.mjs';

/** Theme units (4px each) from which a button of 48px or less is a pill. */
const PILL_UNITS = 6;
const PILL_PX = PILL_UNITS * 4;

/** @returns {boolean} true when the text sets a radius that makes a button fully round */
function hasPillRadius(text) {
  for (const m of text.matchAll(
    /\bborderRadius\s*:\s*(?:(\d+(?:\.\d+)?)|(['"`])(\d+(?:\.\d+)?)(px|%|r?em)\2)/g,
  )) {
    if (m[1] !== undefined) {
      if (Number(m[1]) >= PILL_UNITS) return true;
      continue;
    }
    const size = Number(m[3]);
    if (m[4] === '%' ? size >= 50 : size * (m[4] === 'px' ? 1 : 16) >= PILL_PX) return true;
  }
  return false;
}

/** The text from an opening brace to the one that closes it. */
function readBraces(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(open, i + 1);
    }
  }
  return code.slice(open);
}

/** The `sx` and `style` values of the element itself, not those of elements inside its other props. */
function ownStyles(attrs) {
  const styles = [];
  let i = 0;
  while (i < attrs.length) {
    if (attrs[i] !== '{') {
      i += 1;
      continue;
    }
    const value = readBraces(attrs, i);
    if (/(?:^|\s)(?:sx|style)=$/.test(attrs.slice(0, i))) styles.push(value);
    i += value.length;
  }
  return styles;
}

/** Style constants of the file (`const pillSx = { … }`) with a pill radius. */
function pillConstants(code) {
  const names = [];
  for (const m of code.matchAll(/\bconst\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?=\{)/g)) {
    if (hasPillRadius(readBraces(code, m.index + m[0].length))) names.push(m[1]);
  }
  return names;
}

/** @returns {boolean} true for non-test `.tsx` files under src/ */
export function isButtonShapeCheckedFile(relPath) {
  const p = relPath.replace(/\\/g, '/');
  return p.startsWith('src/') && p.endsWith('.tsx') && !/\.(test|spec)\.tsx$/.test(p);
}

/**
 * Finds buttons whose own `sx` or `style` makes them a pill, directly or through a constant of the
 * same file. An imported constant is not followed.
 * @param {string} source
 * @returns {number[]} 1-based line numbers
 */
export function findPillButtons(source) {
  const code = blankComments(source);
  const constants = pillConstants(code);
  const hits = [];
  for (const m of code.matchAll(/<(?:Button|ToggleButton|ToggleButtonGroup)(?=[\s/>])/g)) {
    const attrs = readOpeningTagAttributes(code, m.index + m[0].length) ?? '';
    const isPill = ownStyles(attrs).some(
      (style) =>
        hasPillRadius(style) ||
        [...style.matchAll(/[\w$]+/g)].some(([word]) => constants.includes(word)),
    );
    if (isPill) hits.push(code.slice(0, m.index).split('\n').length);
  }
  return hits;
}
