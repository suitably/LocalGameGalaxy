import fs from 'node:fs';
import path from 'node:path';

export const SONG_META_FILE = 'song.json';

const STORED_ID = /"id"\s*:\s*"([A-Za-z0-9_-]{1,64})"/;

const reasonOf = (e: unknown): string => {
  // a file system message holds the full path, which a client has no use for
  const code = (e as NodeJS.ErrnoException | null)?.code;
  return code ?? (e instanceof Error ? e.message : String(e));
};

/** A `song.json` that exists but cannot be used; nothing may be written over it (#2262). */
export class UnusableSongMeta extends Error {
  constructor(
    readonly folder: string,
    readonly reason: string,
    /** The song's id when the damaged text still shows it, else empty. */
    readonly storedId = '',
  ) {
    super(
      `${SONG_META_FILE} in the folder "${path.basename(folder)}" cannot be read (${reason}). ` +
        'It was left as it is; repair or remove it, then try again.',
    );
    this.name = 'UnusableSongMeta';
  }
}

/** The JSON object in the folder's `song.json`; null only when there is no such file. */
export async function readMetaFile(folder: string): Promise<Record<string, unknown> | null> {
  let content: string;
  try {
    content = await fs.promises.readFile(path.join(folder, SONG_META_FILE), 'utf-8');
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new UnusableSongMeta(folder, reasonOf(e));
  }
  let raw: unknown;
  let reason = 'not a JSON object';
  try {
    raw = JSON.parse(content);
  } catch (e: unknown) {
    reason = `invalid JSON: ${reasonOf(e)}`;
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  throw new UnusableSongMeta(folder, reason, STORED_ID.exec(content)?.[1]);
}

/** Logs a `song.json` that cannot be used and answers with its error; throws any other error. */
export function logUnusableMeta(e: unknown): UnusableSongMeta {
  if (!(e instanceof UnusableSongMeta)) throw e;
  console.error(
    `[Scanner] Cannot use ${path.join(e.folder, SONG_META_FILE)}, left as it is: ${e.reason}`,
  );
  return e;
}
