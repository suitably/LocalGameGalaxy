import sanitize from 'sanitize-filename';

const MAX_NAME_LENGTH = 400;

/**
 * True for a relative file name that stays inside its item folder on every platform: forward
 * slashes, every segment a plain file name (no `..`, no reserved characters), nothing hidden.
 */
export function isSafeRelativeName(name: unknown): name is string {
  if (typeof name !== 'string' || !name || name.length > MAX_NAME_LENGTH) return false;
  return name
    .split('/')
    .every((seg) => seg !== '' && !seg.startsWith('.') && sanitize(seg) === seg);
}
