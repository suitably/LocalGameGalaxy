/**
 * Import specifier extraction shared by the boundary rules 13, 14 and 15 of
 * scripts/check-architecture.mjs. Pure functions, no file access.
 *
 * Works on the whole source, so imports split over several lines are found. A small scanner
 * blanks comments and remembers which characters lie inside string / template literals; an
 * `import` / `export` keyword inside a literal is not an import. Not a full tokenizer: regex
 * literals and `${}` nesting inside templates are not modelled. To keep a stray backtick (in a
 * regex literal or JSX text) from hiding the rest of a file, an unindented line that starts an
 * import / export statement always ends a template literal.
 */

/** True when an unindented `import` / `export` statement starts at offset `i`. */
function startsStatement(source, i) {
  return (
    (i === 0 || source[i - 1] === '\n') &&
    /^(?:import|export)[\s{*('"]/.test(source.slice(i, i + 8))
  );
}

const IMPORT_RE =
  /(?<![\w$.])(?:(?:import|export)\s+(?:type\s+)?[\w$\s,{}*]*?\bfrom\s*|import\s*\(?\s*)(['"])([^'"\n]+)\1/g;

/**
 * @returns {{code: string, inString: Uint8Array}} `code` has comments replaced by spaces
 * (newlines kept, so offsets and line numbers stay valid); `inString[i]` is 1 inside a literal.
 */
function scan(source) {
  const chars = source.split('');
  const inString = new Uint8Array(source.length);
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const c = source[i];
    if (quote === '`' && startsStatement(source, i)) quote = null;
    if (quote) {
      inString[i] = 1;
      if (c === '\\') {
        if (i + 1 < source.length) inString[i + 1] = 1;
        i += 2;
        continue;
      }
      // Unterminated ' / " literals end at the line break (limits damage from regex literals).
      if (c === quote || (quote !== '`' && c === '\n')) quote = null;
      i++;
      continue;
    }
    if (c === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') chars[i++] = ' ';
      continue;
    }
    if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      for (; i < stop; i++) if (source[i] !== '\n') chars[i] = ' ';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      inString[i] = 1;
    }
    i++;
  }
  return { code: chars.join(''), inString };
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
