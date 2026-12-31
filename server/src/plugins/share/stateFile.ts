import fs from 'node:fs';
import { writeConfigFile } from '../../core/configFile';

/**
 * A small JSON file of library sharing in the server's state folder (not config.json). It may hold
 * secrets: it is written in one step and readable by its owner only.
 */
export function readStateFile(file: string): Record<string, unknown> {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf-8');
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null) return value as Record<string, unknown>;
  } catch {
    // reported below; the parser's message would quote the file, which holds secrets
  }
  // kept for the owner; without it nobody is remembered, which grants nothing
  fs.renameSync(file, `${file}.damaged`);
  console.warn(`[Share] ${file} was damaged and is kept as ${file}.damaged.`);
  return {};
}

export const writeStateFile = (file: string, value: unknown): void =>
  writeConfigFile(file, `${JSON.stringify(value, null, 2)}\n`);
