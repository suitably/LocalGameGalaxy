import fs from 'node:fs';
import path from 'node:path';
import { isSeparationOutput } from './separationOutput';
import type { SeparationFailure } from '../../../core/types';

/**
 * A failed vocal separation (#944) is kept as a hidden file in the song folder, so the song shows
 * it with a retry until a later run succeeds, also after a server restart. Hidden files stay out
 * of song archives.
 */
export const SEPARATION_FAILURE_FILE = '.separation-failure.json';

/** RAM the separation model (`UVR-MDX-NET-Inst_HQ_3`) needs, shown in the out-of-memory hint. */
const SEPARATION_RAM_HINT = '~4 GB RAM';

/** An error of a tool run; `reason` tells a kill by the system (likely OOM) from other failures. */
export class ToolExitError extends Error {
  constructor(
    message: string,
    readonly reason: SeparationFailure['reason'],
  ) {
    super(message);
  }
}

/**
 * The error of a child process that ended unsuccessfully (`close` event arguments). A SIGKILL is
 * what the kernel OOM killer sends, so it gets the out-of-memory hint instead of "code null".
 */
export function toolExitError(
  what: string,
  code: number | null,
  signal: NodeJS.Signals | null,
  ramHint?: string,
): ToolExitError {
  if (signal === 'SIGKILL') {
    const need = ramHint ? `, needs ${ramHint}` : '';
    return new ToolExitError(
      `${what} was stopped by the system (probably out of memory${need})`,
      'out-of-memory',
    );
  }
  if (signal) return new ToolExitError(`${what} was stopped by signal ${signal}`, 'failed');
  return new ToolExitError(`${what} failed with exit code ${code}`, 'failed');
}

export const separationExitError = (code: number | null, signal: NodeJS.Signals | null) =>
  toolExitError('Vocal separation', code, signal, SEPARATION_RAM_HINT);

/** The failure stored for an error thrown by a separation run. */
export function separationFailureOf(err: unknown, at = new Date()): SeparationFailure {
  return {
    reason: err instanceof ToolExitError ? err.reason : 'failed',
    message: err instanceof Error ? err.message : String(err),
    at: at.toISOString(),
  };
}

export async function writeSeparationFailure(
  songDir: string,
  failure: SeparationFailure,
): Promise<void> {
  await fs.promises.writeFile(
    path.join(songDir, SEPARATION_FAILURE_FILE),
    JSON.stringify(failure, null, 2),
    'utf-8',
  );
}

export async function clearSeparationFailure(songDir: string): Promise<void> {
  await fs.promises.rm(path.join(songDir, SEPARATION_FAILURE_FILE), { force: true });
}

/** The stored failure of the folder, or undefined when there is none or it is unreadable. */
export async function readSeparationFailure(
  songDir: string,
  dirFiles: string[],
): Promise<SeparationFailure | undefined> {
  if (!dirFiles.includes(SEPARATION_FAILURE_FILE)) return undefined;
  try {
    const raw = JSON.parse(
      await fs.promises.readFile(path.join(songDir, SEPARATION_FAILURE_FILE), 'utf-8'),
    ) as Record<string, unknown>;
    if (typeof raw?.message !== 'string') return undefined;
    return {
      reason: raw.reason === 'out-of-memory' ? 'out-of-memory' : 'failed',
      message: raw.message,
      at: typeof raw.at === 'string' ? raw.at : '',
    };
  } catch {
    return undefined;
  }
}

/**
 * Output files audio-separator wrote for `audioFile` during a run that then failed: files that
 * were not in the folder before (`before`) and carry the `<audio name>_(` prefix of its output.
 * Other new files (e.g. a video downloaded meanwhile) are left alone.
 */
function partialSeparationOutputs(
  audioFile: string,
  before: ReadonlySet<string>,
  after: string[],
): string[] {
  return after.filter((f) => !before.has(f) && isSeparationOutput(audioFile, f));
}

/** Deletes the partial outputs of a failed run; returns the deleted file names. */
export async function removePartialSeparationOutputs(
  songDir: string,
  audioFile: string,
  before: ReadonlySet<string>,
): Promise<string[]> {
  const after = await fs.promises.readdir(songDir).catch(() => [] as string[]);
  const partial = partialSeparationOutputs(audioFile, before, after);
  await Promise.all(
    partial.map((f) => fs.promises.rm(path.join(songDir, f), { force: true, recursive: true })),
  );
  return partial;
}
