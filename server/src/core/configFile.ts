import fs from 'node:fs';
import path from 'node:path';

/**
 * `config.json` exists but cannot be used. The message is one line, as the Linux host app shows the
 * server's last line, and never quotes the file: it holds passwords and tokens.
 */
export class ConfigFileError extends Error {
  override name = 'ConfigFileError';

  constructor(file: string, reason: string) {
    super(
      `${file} cannot be used: ${reason}. The file was not changed; correct it and start the server again.`,
    );
  }
}

const parseError = (text: string): string | null => {
  try {
    JSON.parse(text);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

const isUnexpectedToken = (message: string | null): boolean =>
  message?.startsWith('Unexpected token') ?? false;

/**
 * What is wrong with `text` and where. V8 names the position of most errors, but for an
 * "Unexpected token" it quotes the text around it instead. The parser reads from left to right, so
 * that token ends the shortest beginning of the text that fails with the same error.
 */
function describeSyntaxError(text: string, message: string): string {
  let reason = 'not valid JSON';
  let position = text.length;
  const located = /^(.*) (?:in|after) JSON at position (\d+)/.exec(message);
  if (located) {
    reason = located[1];
    position = Number(located[2]);
  } else if (isUnexpectedToken(message)) {
    let low = 1;
    let high = text.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (isUnexpectedToken(parseError(text.slice(0, middle)))) high = middle;
      else low = middle + 1;
    }
    reason = 'Unexpected character';
    position = low - 1;
  }
  const before = text.slice(0, position).split('\n');
  return `line ${before.length}, column ${before[before.length - 1].length + 1}: ${reason}`;
}

/**
 * The settings in `file`; an empty file holds none (e.g. created with `touch` for a Docker mount).
 * @throws ConfigFileError when the file cannot be read or holds no settings object
 */
export function readConfigFile(file: string): Record<string, unknown> {
  let text: string;
  try {
    // Windows editors may put a byte order mark in front, which JSON.parse refuses.
    text = fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, '');
  } catch (e) {
    throw new ConfigFileError(file, `reading it failed (${(e as NodeJS.ErrnoException).code})`);
  }
  if (!text.trim()) return {};

  const syntaxError = parseError(text);
  if (syntaxError !== null) {
    throw new ConfigFileError(file, describeSyntaxError(text, syntaxError));
  }
  const value: unknown = JSON.parse(text);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ConfigFileError(file, 'it must hold one object { … } with the settings');
  }
  return value as Record<string, unknown>;
}

/**
 * The list `settings[name]`, a new array; empty when the setting is missing or `null`.
 * @throws ConfigFileError when it is no list or an entry is of another type: with an empty list
 * instead, the next save would delete the value from the file (#1308)
 */
export function readListSetting<T>(
  file: string,
  settings: Record<string, unknown>,
  name: string,
  isEntry: (entry: unknown) => entry is T,
  entryKind: string,
): T[] {
  const value = settings[name] ?? [];
  if (!Array.isArray(value)) {
    throw new ConfigFileError(file, `"${name}" must be a list [ … ], every entry ${entryKind}`);
  }
  if (!value.every(isEntry)) {
    throw new ConfigFileError(file, `every entry of "${name}" must be ${entryKind}`);
  }
  return [...value];
}

/** Errors that mean "this file cannot be replaced here", not "the data could not be written". */
const NOT_REPLACEABLE = new Set(['EBUSY', 'EXDEV', 'EPERM', 'EACCES', 'EROFS']);

/**
 * Writes `text` to a temporary file and renames it, so that a crash or a full disk leaves the old
 * file. Mode, owner and a symbolic link stay; a new file is readable by its owner only, as it holds
 * the tokens and passwords. Where the file cannot be replaced (mounted alone into
 * a container, folder not writable), it is written in place.
 * @throws EACCES or EPERM for a file made read-only: a rename would replace it all the same
 */
export function writeConfigFile(file: string, text: string): void {
  const current = fs.existsSync(file) ? fs.statSync(file) : null;
  if (current) fs.accessSync(file, fs.constants.W_OK);
  const target = current ? fs.realpathSync(file) : file;
  const temp = `${target}.tmp`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    fs.rmSync(temp, { force: true });
    // Readable by the owner only, or until it has the mode of the file it replaces.
    fs.writeFileSync(temp, text, {
      encoding: 'utf-8',
      flag: 'wx',
      flush: true,
      mode: 0o600,
    });
    if (current) {
      const { uid, gid } = fs.statSync(temp);
      if (uid !== current.uid || gid !== current.gid) fs.chownSync(temp, current.uid, current.gid);
      fs.chmodSync(temp, current.mode & 0o777);
    }
    fs.renameSync(temp, target);
  } catch (e) {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      // The folder is not writable, so there is no temporary file either.
    }
    if (!NOT_REPLACEABLE.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
    fs.writeFileSync(target, text, { encoding: 'utf-8', mode: 0o600 });
  }
}
