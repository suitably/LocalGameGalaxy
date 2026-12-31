const test = require('node:test');
const assert = require('node:assert');

const {
  MAX_ATTEMPTS,
  addItems,
  afterFailure,
  askedAgain,
  needsSeparation,
  newItem,
  nextItem,
  sendOrder,
} = require('../dist/plugins/share/auto/logic.js');

const item = (songId, source = 'backlog', addedAt = 0) =>
  newItem({ songId, title: songId, artist: 'Band' }, source, addedAt);
const ids = (items) => items.map((i) => i.songId);

test('only a song with a text and a recording and without stems needs separation', () => {
  const song = { hasText: true, hasStems: false, hasRecording: true };
  assert.strictEqual(needsSeparation(song), true);
  for (const change of [{ hasText: false }, { hasStems: true }, { hasRecording: false }]) {
    assert.strictEqual(needsSeparation({ ...song, ...change }), false);
  }
});

test('one entry per song, also one that was given up', () => {
  const given = { ...item('a'), failed: true };
  const items = addItems([given], [item('a', 'download'), item('b'), item('b')]);
  assert.deepStrictEqual(ids(items), ['a', 'b']);
  assert.strictEqual(items[0].failed, true);
});

test('play queue and asked first, then downloads, then the backlog', () => {
  const items = [
    item('old', 'backlog', 1),
    item('older', 'backlog', 0),
    item('new', 'download', 5),
    item('again', 'asked', 9),
    item('later', 'backlog', 2),
    item('sung', 'backlog', 3),
  ];
  assert.deepStrictEqual(ids(sendOrder(items, ['sung', 'later'])), [
    'sung',
    'later',
    'again',
    'new',
    'older',
    'old',
  ]);
});

test('a failed song waits longer each time, then is given up; others go on', () => {
  let bad = item('bad', 'asked');
  const items = () => [bad, item('good')];
  bad = afterFailure(bad, 'no', 1000);
  const first = bad.notBefore;
  assert.ok(first > 1000 && !bad.failed);
  assert.strictEqual(nextItem(items(), [], 1000).songId, 'good');
  assert.strictEqual(nextItem(items(), [], first).songId, 'bad');
  bad = afterFailure(bad, 'no', first);
  assert.ok(bad.notBefore - first > first - 1000);
  for (let i = bad.attempts; i < MAX_ATTEMPTS; i++) bad = afterFailure(bad, 'still no', 0);
  assert.strictEqual(bad.failed, true);
  assert.strictEqual(bad.error, 'still no');
  assert.deepStrictEqual(ids(sendOrder(items(), ['bad'])), ['good']);

  const again = askedAgain(bad);
  assert.deepStrictEqual([again.failed, again.attempts, again.source], [false, 0, 'asked']);
});
