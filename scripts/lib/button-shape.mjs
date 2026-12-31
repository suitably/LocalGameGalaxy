/**
 * Button shape rule (DESIGN.md §5): the theme gives every button 12px corners, so no `Button`,
 * `ToggleButton` or `ToggleButtonGroup` sets a radius of its own, not even the same 12px. Round
 * icon buttons, `ButtonBase` tiles, chips and search fields are other components and stay out of it.
 * Pure string functions so they can be unit-tested; the wiring lives in check-architecture.mjs.
 */
import { readOpeningTagAttributes } from './header-rules.mjs';
import { blankComments } from './import-specifiers.mjs';

/**
 * Buttons that may keep a radius of their own, as a count per file: the 1-9 keys of the Sudoku
 * keypad are small tiles (`radius.sm`), like the cells above them.
 */
export const BUTTON_RADIUS_EXCEPTIONS = {
  'src/games/sudoku/components/SudokuNumpad.tsx': 1,
};

/**
 * @returns {boolean} true when the text sets a radius, also of one corner or as a shorthand
 * property. Reading `theme.shape.borderRadius` is not setting one.
 */
function setsRadius(text) {
  return /(?<![.\w$])border(?:[A-Z][a-z]+)*Radius['"]?\s*[:,}]/.test(text);
}

/** The text from an opening brace to the one that closes it. */
export function readBraces(code, open) {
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

/** Style constants of the file (`const buttonSx = { … }`) that set a radius. */
function radiusConstants(code) {
  const names = [];
  for (const m of code.matchAll(/\bconst\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?=\{)/g)) {
    if (setsRadius(readBraces(code, m.index + m[0].length))) names.push(m[1]);
  }
  return names;
}

/** @returns {boolean} true for non-test `.tsx` files under src/ */
export function isButtonShapeCheckedFile(relPath) {
  const p = relPath.replace(/\\/g, '/');
  return p.startsWith('src/') && p.endsWith('.tsx') && !/\.(test|spec)\.tsx$/.test(p);
}

/**
 * Finds buttons whose own `sx` or `style` sets a radius, directly or through a constant of the same
 * file. An imported constant is not followed.
 * @param {string} source
 * @returns {number[]} 1-based line numbers
 */
export function findReshapedButtons(source) {
  const code = blankComments(source);
  const constants = radiusConstants(code);
  const hits = [];
  for (const m of code.matchAll(/<(?:Button|ToggleButton|ToggleButtonGroup)(?=[\s/>])/g)) {
    const attrs = readOpeningTagAttributes(code, m.index + m[0].length) ?? '';
    const isReshaped = ownStyles(attrs).some(
      (style) =>
        setsRadius(style) ||
        [...style.matchAll(/[\w$]+/g)].some(([word]) => constants.includes(word)),
    );
    if (isReshaped) hits.push(code.slice(0, m.index).split('\n').length);
  }
  return hits;
}
