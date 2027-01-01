import test from 'node:test';
import assert from 'node:assert/strict';
import { judgePrecache, precachedFiles } from './precache-size.mjs';

test('reads the files of the precache, each once and nothing behind the list', () => {
  const minified =
    's.precacheAndRoute([{url:"index.html",revision:"1"},{url:"assets/a-[x].js",revision:null},' +
    '{url:"index.html",revision:"1"}],{}),s.registerRoute(x,[{url:"later.js"}])';
  assert.deepEqual(precachedFiles(minified), ['index.html', 'assets/a-[x].js']);
  const readable = `workbox.precacheAndRoute([{
    "url": "index.html",
    "revision": "1"
  }], {});`;
  assert.deepEqual(precachedFiles(readable), ['index.html']);
  assert.deepEqual(precachedFiles('self.skipWaiting()'), []);
});

test('only a precache above the limit is too large, and its largest files come first', () => {
  const files = [
    { name: 'small.js', bytes: 1 },
    { name: 'large.js', bytes: 9 },
  ];
  assert.equal(judgePrecache(files, 10).tooLarge, false);
  const judged = judgePrecache(files, 9);
  assert.equal(judged.tooLarge, true);
  assert.equal(judged.total, 10);
  assert.deepEqual(
    judged.largest.map(({ name }) => name),
    ['large.js', 'small.js'],
  );
});
