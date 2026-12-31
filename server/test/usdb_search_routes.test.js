const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// yt-dlp stub: notes its arguments one per line; a search prints $YT_OUT, the download of "fail"
// fails, the one of "wait" stays until the test removes the file $YT_WAIT.
const YT_DLP = `#!/bin/sh
[ "$1" = "--version" ] && exit 0
case "$*" in
  *ytsearch*) printf '%s\\n' "$@" > "$YT_ARGS"; cat "$YT_OUT"; exit 0 ;;
  *watch?v=fail*) exit 1 ;;
  *watch?v=wait*) while [ -e "$YT_WAIT" ]; do sleep 0.02; done; exit 1 ;;
esac
`;

test('USDB and YouTube search, list and clearing of downloads (#1610)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { setUsdbSessionCookie } = require('../dist/plugins/melodiq/services/usdb.js');
  const http = require('../dist/utils/http.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-search-'));
  const file = (name) => path.join(tmp, name);
  fs.mkdirSync(file('bin'));
  fs.mkdirSync(file('library'));
  fs.writeFileSync(file('bin/yt-dlp'), YT_DLP, { mode: 0o755 });
  const oldPath = process.env.PATH;
  Object.assign(process.env, {
    PATH: `${file('bin')}${path.delimiter}${oldPath}`,
    YT_ARGS: file('args'),
    YT_OUT: file('out'),
    YT_WAIT: file('wait'),
  });
  const app = await createGalaxyServer({ activePlugins: ['melodiq'] });
  serverConfig.addDirectory(file('library'));
  t.after(() => {
    process.env.PATH = oldPath;
    for (const name of ['YT_ARGS', 'YT_OUT', 'YT_WAIT']) delete process.env[name];
    serverConfig.removeDirectory(file('library'));
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const send = async (method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, body: await res.json() };
  };
  const get = (url) => send('GET', url);

  await t.test('YouTube: no query', async () => {
    assert.strictEqual((await get('/api/youtube/search')).status, 400);
  });

  await t.test('YouTube: maps the results and skips a line that is no JSON', async () => {
    const video = (id) => ({
      id,
      title: `Video ${id}`,
      duration: 61,
      duration_string: '1:01',
      uploader: 'Band',
      webpage_url: `https://www.youtube.com/watch?v=${id}`,
      thumbnail: `https://i.ytimg.com/${id}.jpg`,
      formats: ['left out'],
    });
    fs.writeFileSync(
      file('out'),
      `${JSON.stringify(video('a'))}\nWARNING: x\n${JSON.stringify(video('b'))}\n`,
    );
    const { status, body } = await get('/api/youtube/search?q=band&limit=2');
    assert.strictEqual(status, 200);
    const expected = ['a', 'b'].map((id) => {
      const { webpage_url: url, formats: _formats, ...rest } = video(id);
      return { ...rest, url };
    });
    assert.deepStrictEqual(body, expected);
  });

  await t.test('YouTube: the query stays one argument, a bad limit is 5', async () => {
    const query = '--exec "rm x"; $(id)';
    await get(`/api/youtube/search?limit=abc&q=${encodeURIComponent(query)}`);
    const args = fs.readFileSync(file('args'), 'utf8').trimEnd().split('\n');
    assert.deepStrictEqual(args, ['--dump-json', '--no-playlist', '--', `ytsearch5:${query}`]);
  });

  await t.test('USDB: free text is "Artist - Title", else artist or title', async () => {
    serverConfig.setUsdbCredentials('singer', 'secret');
    setUsdbSessionCookie('PHPSESSID=x');
    const cells = (values) => values.map((value) => `<td>${value}</td>`).join('');
    const row = (id, artist, title) =>
      `<tr data-songid="${id}">${cells([artist, `<a href="?link=detail&id=${id}">${title}</a>`])}</tr>`;
    let asked = [];
    t.mock.method(http, 'httpsPost', async (_url, body) => {
      const form = new URLSearchParams(body);
      const [artist, title] = [form.get('interpret'), form.get('title')];
      asked.push([artist, title]);
      const own = artist ? row(1, 'Queen', 'One Vision') : row(2, 'Abba', 'Dancing Queen');
      return { status: 200, cookies: [], body: own + row(3, 'Queen', 'Queen') };
    });
    const search = async (q) => {
      asked = [];
      const { status, body } = await get(`/api/usdb/search?q=${encodeURIComponent(q)}`);
      assert.strictEqual(status, 200);
      return body;
    };

    assert.deepStrictEqual(
      (await search('Queen - Bohemian - Live')).songs.map((s) => s.usdbId),
      ['1', '3'],
    );
    assert.deepStrictEqual(asked, [['Queen', 'Bohemian - Live']]);

    const both = await search('Queen');
    assert.deepStrictEqual(asked, [
      ['Queen', ''],
      ['', 'Queen'],
    ]);
    assert.deepStrictEqual(
      both.songs.map((s) => s.usdbId),
      ['1', '3', '2'],
    );
    assert.deepStrictEqual([both.totalResults, both.totalPages], [3, 1]);

    await search('a-ha');
    assert.deepStrictEqual(asked, [
      ['a-ha', ''],
      ['', 'a-ha'],
    ]);
    await search('a-ha - Take On Me');
    assert.deepStrictEqual(asked, [['a-ha', 'Take On Me']]);
  });

  await t.test('downloads: list, remove one, clear the finished ones', async () => {
    fs.writeFileSync(file('wait'), '');
    const job = (title, video) => ({
      artist: 'Band',
      title,
      youtubeUrl: `https://www.youtube.com/watch?v=${video.padEnd(11, '_')}`,
    });
    const queue = async (...jobs) => (await send('POST', '/api/usdb/download', jobs)).body.jobIds;
    const list = async () => (await get('/api/usdb/jobs')).body;
    const until = async (check) => {
      for (const end = Date.now() + 10_000; Date.now() < end;) {
        if (await check()) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.fail(JSON.stringify(await list()));
    };
    const statusOf = async (id) => (await list()).find((j) => j.jobId === id)?.status;

    const [failed, alsoFailed] = await queue(job('One', 'fail'), job('Two', 'fail'));
    await until(async () => (await list()).every((j) => j.status === 'error'));
    const [running, pending] = await queue(job('Three', 'wait'), job('Four', 'wait'));
    await until(async () => (await statusOf(running)) === 'running');
    const all = await list();
    assert.deepStrictEqual(
      all.map((j) => [j.jobId, j.title]),
      [
        [failed, 'One'],
        [alsoFailed, 'Two'],
        [running, 'Three'],
        [pending, 'Four'],
      ],
    );

    assert.strictEqual((await send('DELETE', `/api/usdb/jobs/${failed}`)).status, 200);
    assert.deepStrictEqual(
      (await list()).map((j) => j.jobId),
      [alsoFailed, running, pending],
    );
    assert.strictEqual((await send('DELETE', '/api/usdb/jobs')).status, 200);
    assert.deepStrictEqual(
      (await list()).map((j) => j.jobId),
      [running, pending],
      'what runs or waits stays',
    );

    fs.rmSync(file('wait'));
    await until(async () => (await list()).every((j) => j.status === 'error'));
  });
});
