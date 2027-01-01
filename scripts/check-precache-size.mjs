#!/usr/bin/env node
/**
 * Everybody who opens the app downloads the whole precache in the background, also a guest who plays one
 * dice game on mobile data (#2597). Fails when it grows past the limit, so that the next large dependency
 * is noticed.
 *
 *   npm run build && npm run check:precache-size
 *
 * Too large? Keep what hardly anybody needs out of it (`globIgnores` and `runtimeCaching` in
 * `vite.config.ts`, and name it in ADR-0016), or raise the limit in the same pull request and say why.
 */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { judgePrecache, precachedFiles } from './lib/precache-size.mjs';

/** Bytes before compression, which do not depend on how a host compresses. */
const LIMIT = 8_500_000;

const dist = path.resolve(import.meta.dirname, '../dist');
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`;

const names = precachedFiles(fs.readFileSync(path.join(dist, 'sw.js'), 'utf8'));
if (names.length === 0) throw new Error('No precache list found in dist/sw.js');
const contents = names.map((name) => fs.readFileSync(path.join(dist, name)));
const files = names.map((name, index) => ({ name, bytes: contents[index].length }));
const { total, tooLarge, largest } = judgePrecache(files, LIMIT);
const gzipped = contents.reduce((sum, content) => sum + gzipSync(content).length, 0);

const size = `${names.length} files, ${megabytes(total)} (${megabytes(gzipped)} gzipped)`;
if (tooLarge) {
  console.error(`The precache is ${size}; the limit is ${megabytes(LIMIT)}. Its largest files:`);
  for (const { name, bytes } of largest) console.error(`  ${megabytes(bytes)}  ${name}`);
  console.error('What to do: scripts/check-precache-size.mjs');
  process.exitCode = 1;
} else {
  console.log(`Precache: ${size} of at most ${megabytes(LIMIT)}.`);
}
