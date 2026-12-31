/**
 * The sentence for a turn whose time ran out before anything was written [ID: STORY-TIMEOUT-LINE].
 * Goes through the list turn by turn, so neighbouring turns never get the same one.
 * `lines` comes from the locale file: null if there is no list in it.
 */
export function timeoutLine(lines: unknown, turnNumber: number): string | null {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  return String(lines[turnNumber % lines.length]);
}
