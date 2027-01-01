#!/usr/bin/env node
/** Writes the push relay's copy of the Web Push file; `check:hygiene` fails when it is out of date. */
import { readFileSync, writeFileSync } from 'node:fs';
import { COPY, SOURCE, relayCopy } from './lib/push-relay-webpush.mjs';

const path = (file) => new URL(`../${file}`, import.meta.url);
const read = (file) => readFileSync(path(file), 'utf8');
writeFileSync(path(COPY), relayCopy(read(SOURCE), read(COPY)));
console.log(`✔ ${COPY} written from ${SOURCE}`);
