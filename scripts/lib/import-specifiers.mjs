/**
 * Import specifier extraction shared by the boundary rules 13, 14 and 15 of
 * scripts/check-architecture.mjs. Pure functions, no file access.
 *
 * Works on the whole source, so imports split over several lines are found. A small scanner
 * blanks comments and remembers which characters lie inside string, template and regex literals;
 * an `import` / `export` keyword inside a literal is not an import. `${ … }` inside a template
 * switches back to code (brace depth, nesting works). Regex literals are recognised by a
 * heuristic on the previous token. Not a full tokenizer. To keep a stray backtick (in JSX text)
 * from hiding the rest of a file, an unindented line that starts an import / export statement
 * always ends a template literal.
 */

/** True when an unindented `import` / `export` statement starts at offset `i`. */
function startsStatement(source, i) {
  return (
    (i === 0 || source[i - 1] === '\n') &&
    /^(?:import|export)[\s{*('"]/.test(source.slice(i, i + 8))
  );
}

const IMPORT_RE =
  /(?<![\w$.])(?:(?:import|export)\s+(?:type\s+)?[\w$\s,{}*]*?\bfrom\s*|import\s*\(?\s*)(['"`])((?:(?!\$\{)[^'"`\n])+)\1/g;

// No `}`: after a block or object literal a `/` is read as a division.
const REGEX_PREV_CHARS = '(,=:[!&|?{;+-*%<>~^';
const REGEX_PREV_WORDS = new Set([
  'return',
  'typeof',
  'case',
  'in',
  'of',
  'void',
  'delete',
  'throw',
  'new',
  'yield',
  'await',
]);

/** Whether the `/` at `i` starts a regex literal, given the last significant char at `last`. */
function startsRegex(source, i, last) {
  if (source[i - 1] === '<') return false; // JSX closing tag
  if (last < 0) return true;
  const c = source[last];
  // `a++ / 2` and `a-- / 2` divide.
  if ((c === '+' || c === '-') && source[last - 1] === c) return false;
  if (REGEX_PREV_CHARS.includes(c)) return true;
  if (/[\w$]/.test(c)) {
    let s = last;
    while (s > 0 && /[\w$]/.test(source[s - 1])) s--;
    if (REGEX_PREV_WORDS.has(source.slice(s, last + 1))) return true;
  }
  return source.slice(last + 1, i).includes('\n'); // line start
}

/** Offset of the closing `/` of a regex literal starting at `i`, or -1 when the line has none. */
function regexEnd(source, i) {
  let inClass = false;
  for (let j = i + 1; j < source.length; j++) {
    const c = source[j];
    if (c === '\n') return -1;
    if (c === '\\') j++;
    else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) return j;
  }
  return -1;
}

/**
 * @returns {{code: string, inString: Uint8Array}} `code` has comments replaced by spaces
 * (newlines kept, so offsets and line numbers stay valid); `inString[i]` is 1 inside a literal.
 */
function scan(source) {
  const chars = source.split('');
  const inString = new Uint8Array(source.length);
  const stack = []; // saved brace depths of the enclosing `${` expressions
  let depth = 0;
  let last = -1; // offset of the last significant code character
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const c = source[i];
    if ((quote === '`' || stack.length) && startsStatement(source, i)) {
      quote = null;
      stack.length = 0;
      depth = 0;
    }
    if (quote) {
      inString[i] = 1;
      if (c === '\\') {
        if (i + 1 < source.length) inString[i + 1] = 1;
        i += 2;
        continue;
      }
      if (quote === '`' && c === '$' && source[i + 1] === '{') {
        inString[i + 1] = 1;
        stack.push(depth);
        depth = 0;
        quote = null;
        i += 2;
        continue;
      }
      // Unterminated ' / " literals end at the line break (limits damage from JSX text).
      if (c === quote || (quote !== '`' && c === '\n')) {
        quote = null;
        last = i;
      }
      i++;
      continue;
    }
    // `://` is a URL in JSX text, not a comment.
    if (c === '/' && source[i + 1] === '/' && source[i - 1] !== ':') {
      while (i < source.length && source[i] !== '\n') chars[i++] = ' ';
      continue;
    }
    if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      for (; i < stop; i++) if (source[i] !== '\n') chars[i] = ' ';
      continue;
    }
    if (c === '/' && startsRegex(source, i, last)) {
      const end = regexEnd(source, i);
      if (end !== -1) {
        inString.fill(1, i, end + 1);
        last = end;
        i = end + 1;
        continue;
      }
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      inString[i] = 1;
    } else if (stack.length && c === '{') depth++;
    else if (stack.length && c === '}') {
      if (depth === 0) {
        depth = stack.pop();
        quote = '`';
        inString[i] = 1;
      } else depth--;
    }
    if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') last = i;
    i++;
  }
  return { code: chars.join(''), inString };
}

/**
 * The source with every comment (block, line and trailing) replaced by spaces; newlines are kept,
 * so offsets and line numbers stay valid. `/*` or `//` inside a string, template or regex literal
 * is not a comment. The gate scripts match their rules against this.
 */
export function blankComments(source) {
  return scan(source).code;
}

/**
 * Every module specifier of `import … from`, `import type … from`, `export … from`, `import '…'`
 * and `import('…')`, also when the statement spans several lines.
 * @returns {{specifier: string, line: number, snippet: string}[]} `line` is the 1-based line of
 * the specifier, `snippet` that line trimmed.
 */
export function findImportSpecifiers(source) {
  const { code, inString } = scan(source);
  const lines = source.split('\n');
  const found = [];
  let line = 1;
  let cursor = 0;
  for (const m of code.matchAll(IMPORT_RE)) {
    if (inString[m.index]) continue;
    const at = m.index + m[0].lastIndexOf(m[1] + m[2] + m[1]);
    for (; cursor < at; cursor++) if (code[cursor] === '\n') line++;
    found.push({ specifier: m[2], line, snippet: lines[line - 1].trim() });
  }
  return found;
}
