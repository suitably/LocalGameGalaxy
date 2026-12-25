import assert from 'node:assert/strict';
import test from 'node:test';
import { collectChangelog, validateFragment } from './changelog.mjs';
import {
  RELEASES_KEPT,
  USER_LINE_MAX,
  addRelease,
  splitUserLines,
  validateUserLines,
} from './whats-new.mjs';

const EN = 'en: **Join with one scan:** guests on the same Wi-Fi join without internet.';
const DE = 'de: **Beitreten mit einem Scan:** Gäste im selben WLAN kommen ohne Internet dazu.';
const BODY = '- **Party room** (#1): `src/x.ts` does it.';
const valid = `${EN}\n${DE}\n\n${BODY}\n`;

test('user lines are optional and separate from the changelog text', () => {
  assert.deepEqual(validateFragment('1-x.added.md', valid), []);
  assert.deepEqual(validateFragment('1-x.added.md', `${BODY}\n`), []);
  assert.deepEqual(splitUserLines(valid.replace(/\n/g, '\r\n')), {
    user: [
      { lang: 'en', text: EN.slice(4) },
      { lang: 'de', text: DE.slice(4) },
    ],
    body: BODY,
  });
  assert.deepEqual(splitUserLines(BODY), { user: [], body: BODY });
});

test('a user line keeps the limit, without counting the bold marks', () => {
  const lines = (en) => `en: ${en}\nde: Kurz.\n\n${BODY}`;
  const lead = '**Lead:** ';
  const longest = lead + 'x'.repeat(USER_LINE_MAX - 'Lead: '.length);
  assert.deepEqual(validateUserLines(lines(longest)), []);
  const [error, ...more] = validateFragment('1-x.added.md', lines(`${longest}x`));
  assert.match(error, /1-x\.added\.md: "en:" has 121 characters, at most 120/);
  assert.deepEqual(more, []);
});

test('developer text is refused in a user line', () => {
  for (const [text, what] of [
    ['Faster `useNow` hook.', /backticks/],
    ['Rooms work again (#12).', /issue number/],
    ['Rooms as in ADR-0014.', /ADR/],
    ['See https://example.org for more.', /link/],
    ['Reads config.json again.', /file name/],
    ['Moved to src/lib/webrtc/qrLink.go.', /file name/],
    ['A **bold** word.', /bold/],
    ['', /empty/],
  ]) {
    const errors = validateUserLines(`en: ${text}\nde: Gut.\n\n${BODY}`);
    assert.equal(errors.length, 1, `${text}: ${errors.join(' | ')}`);
    assert.match(errors[0], what);
  }
  assert.deepEqual(validateUserLines(`en: On/off, 16:9, v2.0.\nde: An/aus.\n\n${BODY}`), []);
});

test('both languages once, first in the file, and never without changelog text', () => {
  assert.match(validateUserLines(`${EN}\n\n${BODY}`)[0], /exactly one "de:"/);
  assert.match(validateUserLines(`${EN}\n${EN}\n${DE}\n\n${BODY}`)[0], /exactly one "en:"/);
  assert.match(validateUserLines(`${BODY}\n\n${EN}\n${DE}`)[0], /must be the first lines/);
  assert.match(validateUserLines(`${EN}\n${DE}\n`)[0], /only user lines/);
});

test('a release takes only fragments with user lines, and CHANGELOG.md only the rest', () => {
  const fragments = [
    { type: 'added', content: valid },
    { type: 'added', content: '- Groundwork.' },
    { type: 'fixed', content: 'en: Fixed.\nde: Behoben.\n\nA fix.' },
  ];
  const old = [{ version: '1.0.0', date: 'd', items: [] }];
  assert.deepEqual(addRelease(old, fragments, '1.1.0', '2026-01-02'), [
    {
      version: '1.1.0',
      date: '2026-01-02',
      items: [
        { type: 'added', en: EN.slice(4), de: DE.slice(4) },
        { type: 'fixed', en: 'Fixed.', de: 'Behoben.' },
      ],
    },
    ...old,
  ]);
  assert.deepEqual(addRelease(old, [fragments[1]], '1.1.0', 'd'), old);

  const log = collectChangelog('## [Unreleased]\n', fragments, '1.1.0', '2026-01-02');
  assert.match(
    log,
    /### Added\n\n- \*\*Party room\*\*.*\n- Groundwork\.\n\n### Fixed\n\n- A fix\./,
  );
  assert.doesNotMatch(log, /^(en|de):/m);
});

test('only the newest releases are kept', () => {
  const old = Array.from({ length: RELEASES_KEPT }, (_, i) => ({ version: `0.${99 - i}.0` }));
  const next = addRelease(old, [{ type: 'added', content: valid }], '1.0.0', 'd');
  assert.equal(next.length, RELEASES_KEPT);
  assert.equal(next[0].version, '1.0.0');
  assert.equal(next.at(-1).version, old.at(-2).version);
});
