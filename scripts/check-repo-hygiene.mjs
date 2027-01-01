#!/usr/bin/env node
/**
 * Deterministic repository prechecks. Pure Node, no dependencies, no install needed
 * (runs before `npm ci` in CI). Exit code 1 on any error; warnings never fail.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { COPY, SOURCE, relayCopy } from './lib/push-relay-webpush.mjs';

const errors = [];
const warnings = [];
const files = execFileSync('git', ['ls-files', '-z'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\0')
  .filter((f) => f && existsSync(f)); // skip files deleted in the working tree

const isText = (f) => /\.(ts|tsx|js|jsx|mjs|cjs|json|md|ya?ml|css|html|yml)$/.test(f);
const read = (f) => readFileSync(f, 'utf8');
const textFiles = files.filter(
  (f) => isText(f) && !f.includes('package-lock.json') && !f.startsWith('dev-dist/'),
);

// 1. Leftover merge/patch artifacts & keystores
for (const f of files) {
  if (/\.(orig|rej|bak)$/.test(f) || /(^|\/)(patch|pr\d+)\.diff$/.test(f)) {
    errors.push(`Stray artifact tracked in git: ${f}`);
  }
  if (/\.(jks|keystore|p12)$/i.test(f) || /(^|\/)keystore\.properties$/i.test(f)) {
    errors.push(`Keystore or signing file tracked in git: ${f}`);
  }
}

// 2. Merge conflict markers
for (const f of textFiles) {
  if (/^(<<<<<<< |>>>>>>> )/m.test(read(f))) errors.push(`Merge conflict marker in ${f}`);
}

// 3. JSON validity (package.json, locales, baselines, etc.; tsconfig allows comments -> skipped)
for (const f of files.filter(
  (x) => x.endsWith('.json') && !/tsconfig|\.vscode|package-lock/.test(x),
)) {
  try {
    JSON.parse(read(f));
  } catch (e) {
    errors.push(`Invalid JSON in ${f}: ${e.message}`);
  }
}

// 4. i18n key parity de <-> en (any gap fails)
const flatten = (o, p = '') =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? flatten(v, `${p}${k}.`) : [`${p}${k}`],
  );
try {
  const de = new Set(flatten(JSON.parse(read('public/locales/de/translation.json'))));
  const en = new Set(flatten(JSON.parse(read('public/locales/en/translation.json'))));
  const gaps = [
    ...[...de].filter((k) => !en.has(k)).map((k) => `en:${k}`),
    ...[...en].filter((k) => !de.has(k)).map((k) => `de:${k}`),
  ];
  if (gaps.length)
    errors.push(`i18n: ${gaps.length} missing key(s), e.g. ${gaps.slice(0, 3).join(', ')}`);
} catch (e) {
  errors.push(`i18n parity check failed: ${e.message}`);
}

// 4b. One place for strings (ADR-0011 item 8): the parity check above only sees public/locales
for (const f of textFiles.filter((x) => /^src\/.*\.(ts|tsx)$/.test(x))) {
  if (/\baddResource(?:s|Bundle)?\(/.test(read(f)))
    errors.push(
      `i18n strings registered in ${f}: put them in public/locales/{de,en}/translation.json`,
    );
}

// 5. Focused tests / debugger statements committed
for (const f of textFiles.filter((x) => /\.(test|spec)\.(ts|tsx|js)$/.test(x))) {
  if (/\b(it|test|describe)\.only\(/.test(read(f))) errors.push(`Focused test (.only) in ${f}`);
}
for (const f of textFiles.filter((x) => /^src\/.*\.(ts|tsx)$/.test(x))) {
  if (/^\s*debugger;?\s*$/m.test(read(f))) errors.push(`debugger statement in ${f}`);
}

// 6. Secret patterns
const secretPatterns = [
  [/-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/, 'private key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub token'],
];
for (const f of textFiles.filter((x) => !/^docs\//.test(x) && !/\.example\./.test(x))) {
  const c = read(f);
  for (const [re, label] of secretPatterns)
    if (re.test(c)) errors.push(`Possible ${label} in ${f}`);
}

// 7. Workflow hygiene: no tabs, explicit permissions, timeouts
// The push relay folder is cloned into users' own repositories, workflow included (#1487).
const workflowFile = /^(server\/cloudflare-push-relay\/)?\.github\/workflows\/.*\.ya?ml$/;
for (const f of files.filter((x) => workflowFile.test(x))) {
  const c = read(f);
  if (/\t/.test(c)) errors.push(`Tab character in ${f} (YAML requires spaces)`);
  for (const m of c.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/gm)) {
    if (!m[1].startsWith('./') && !/@[0-9a-f]{40}$/.test(m[1]))
      errors.push(`Action not pinned to a commit SHA in ${f}: ${m[1]}`);
  }
  if (!/^permissions:/m.test(c)) errors.push(`Workflow ${f} has no top-level permissions block`);
  if (/node-version:\s*['"]?\d+/m.test(c)) {
    errors.push(`Hardcoded node-version in ${f} - use 'node-version-file: .nvmrc' instead`);
  }
  if (/curl\s+[^\n|]+\|\s*(?:bash|sh)|bash\s*<\(\s*curl/i.test(c)) {
    errors.push(
      `Disallowed curl | bash pattern detected in ${f} - use a pinned GitHub action instead`,
    );
  }
}

// 8. The push relay's copy of the Web Push file (#2601)
try {
  if (read(COPY) !== relayCopy(read(SOURCE), read(COPY)))
    errors.push(
      `Generated part of ${COPY} differs from ${SOURCE}: change the source, then npm run sync:push-relay`,
    );
} catch (e) {
  errors.push(`Push relay copy: ${e.message}`);
}

// 9. Large tracked files
for (const f of files) {
  try {
    const mb = statSync(f).size / 1024 / 1024;
    if (mb > 5) warnings.push(`Large tracked file (${mb.toFixed(1)} MB): ${f}`);
  } catch {
    /* deleted in working tree */
  }
}

for (const w of warnings) console.warn(`⚠ ${w}`);
for (const e of errors) console.error(`✖ ${e}`);
if (errors.length) {
  console.error(`\n${errors.length} precheck error(s).`);
  process.exit(1);
}
console.log(
  `✔ Repository prechecks passed (${files.length} files, ${warnings.length} warning(s)).`,
);
