const test = require('node:test');
const assert = require('node:assert');

const { visibleRemoteSongs, dueCheck } = require('../dist/plugins/share/remote/view.js');
const { parseSongMeta } = require('../dist/plugins/share/remote/songMeta.js');

const peer = (hostId, state, ids) => ({
  hostId,
  name: hostId,
  state,
  songs: new Map(ids.map((id) => [id, { id, title: id, artist: '', meta: {} }])),
});
const listed = (local, peers) =>
  visibleRemoteSongs(local, peers).map((v) => `${v.hostId}:${v.song.id}`);

test('a song that is here, or has its former id here, is the local one', () => {
  const local = [{ id: 'a' }, { id: 'new', legacyId: 'b', garbledId: 'g' }];
  assert.deepStrictEqual(listed(local, [peer('pc', 'online', ['a', 'b', 'g', 'c'])]), ['pc:c']);
});

test('only reachable devices are listed, and a song on two of them once', () => {
  const peers = [
    peer('off', 'away', ['a']),
    peer('new', 'unknown', ['b']),
    peer('pc', 'online', ['c']),
    peer('nas', 'online', ['c', 'd']),
  ];
  assert.deepStrictEqual(listed([], peers), ['pc:c', 'nas:d']);
});

test('what is due for a device', () => {
  const times = { pingMs: 10, listMs: 100, revokedMs: 1000 };
  const at = (state, reason, now, listedAt = 0) =>
    dueCheck({ state, reason, checkedAt: 0, listedAt }, now, times);
  assert.strictEqual(at('unknown', null, 0), 'list');
  assert.strictEqual(at('online', null, 9), null);
  assert.strictEqual(at('online', null, 10), 'ping');
  assert.strictEqual(at('online', null, 100), 'list');
  assert.strictEqual(at('away', 'unreachable', 10), 'list');
  assert.strictEqual(at('away', 'revoked', 999), null);
  assert.strictEqual(at('away', 'revoked', 1000), 'list');
});

test('file names another server sends stay inside the song folder', () => {
  const meta = parseSongMeta({
    txt: 'song.txt',
    media: { audio: '../secret.mp3', video: '/etc/passwd', cover: 'cover.jpg', other: 'x' },
    videoUrl: 'file:///etc/passwd',
  });
  assert.deepStrictEqual(meta.media, { cover: 'cover.jpg' });
  assert.strictEqual(meta.videoUrl, undefined);
  assert.strictEqual(parseSongMeta({ txt: '../x.txt' }), undefined);
  assert.strictEqual(parseSongMeta(null), undefined);
});
