const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { serverConfig } = require('../dist/config.js');
const { createGalaxyServer } = require('../dist/core/app.js');
const { setUsdbSessionCookie } = require('../dist/plugins/melodiq/services/usdb.js');
const http = require('../dist/utils/http.js');

const NOTES = '#BPM:300\n#GAP:0\n: 0 4 60 la\nE\n';
const page = (txt) => ({ body: `<textarea>${txt}</textarea>` });

test('a download whose lyrics USDB does not give fails (#2261)', async (t) => {
  // a yt-dlp stand-in first in PATH: it notes that it was asked and writes "audio" as recording
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-usdb-failure-'));
  const [bin, library] = ['bin', 'library'].map((dir) => path.join(tmp, dir));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  const asked = path.join(tmp, 'asked');
  const stub = fs.readFileSync(path.join(__dirname, '../test-support/yt-dlp.sh'), 'utf-8');
  fs.writeFileSync(
    path.join(bin, 'yt-dlp'),
    stub.replace('exit 0', `case "$*" in *youtu*) echo "$*" >> "${asked}" ;; esac\nexit 0`),
    { mode: 0o755 },
  );

  const { downloadDir, autoVocalSeparation } = serverConfig;
  const { PATH } = process.env;
  process.env.PATH = `${bin}${path.delimiter}${PATH}`;
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  Object.assign(serverConfig, { downloadDir: library, autoVocalSeparation: false });
  t.after(() => {
    process.env.PATH = PATH;
    serverConfig.removeDirectory(library);
    Object.assign(serverConfig, { downloadDir, autoVocalSeparation });
    serverConfig.setUsdbCredentials('', '');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** What usdb.animux.de answers to the login and to the request for the lyrics. */
  const usdb = { login: null, lyrics: null };
  t.mock.method(http, 'httpsPost', async (url) => {
    const answer = url.includes('link=login') ? usdb.login : usdb.lyrics;
    if (answer instanceof Error) throw answer;
    return { status: 200, cookies: ['PHPSESSID=abc; path=/'], ...answer };
  });
  const loggedIn = { body: '<a>logout</a>' };
  const refused = new Error('connect ECONNREFUSED');

  t.beforeEach(() => {
    serverConfig.setUsdbCredentials('singer', 'secret');
    setUsdbSessionCookie(null);
    fs.rmSync(asked, { force: true });
  });

  const headers = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };
  /** Runs one download to its end; resolves to its status. */
  const download = async (request) => {
    const res = await app.request('/api/usdb/download', {
      method: 'POST',
      headers,
      body: JSON.stringify({ youtubeUrl: 'https://youtu.be/xxxxxxxxxxx', ...request }),
    });
    const { jobIds } = await res.json();
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const job = await (await app.request(`/api/usdb/status/${jobIds[0]}`, { headers })).json();
      if (job.status === 'done' || job.status === 'error') return job;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out');
  };
  const folderOf = (title) => path.join(library, `Band - ${title}`);
  const txtOf = (title) => path.join(folderOf(title), `Band - ${title}.txt`);
  const addSong = (title, text) => {
    fs.mkdirSync(folderOf(title));
    fs.writeFileSync(txtOf(title), text);
  };

  const failures = {
    'USDB refuses the connection': [refused, null, /^USDB is not reachable: .*ECONNREFUSED/],
    'USDB refuses the login': [{ body: 'wrong password' }, null, /^USDB login failed/],
    'the lyrics get no answer': [
      loggedIn,
      new Error('no answer in time'),
      /^USDB is not reachable/,
    ],
    'USDB fails the lyrics': [loggedIn, { status: 500, body: '' }, /USDB .*HTTP 500/],
    'USDB has a text without notes': [
      loggedIn,
      page('#TITLE:x\n#ARTIST:y\n'),
      /^USDB has no notes/,
    ],
  };
  for (const [name, [login, lyrics, reason]] of Object.entries(failures)) {
    await t.test(`${name}: an error, no folder, YouTube is not asked`, async () => {
      Object.assign(usdb, { login, lyrics });
      const job = await download({ usdbId: '123', artist: 'Band', title: 'New' });
      assert.strictEqual(job.status, 'error');
      assert.match(job.error, reason);
      assert.ok(!fs.existsSync(folderOf('New')));
      assert.ok(!fs.existsSync(asked));
    });
  }

  await t.test('a song left without notes by an earlier download stays as it is', async () => {
    usdb.login = refused;
    const headersOnly = '#TITLE:Silent\n#ARTIST:Band\n#MP3:old.m4a\n#BPM:200\n#GAP:0\n';
    addSong('Silent', headersOnly);
    const job = await download({ usdbId: '123', artist: 'Band', title: 'Silent' });
    assert.strictEqual(job.status, 'error');
    assert.strictEqual(fs.readFileSync(txtOf('Silent'), 'utf-8'), headersOnly);
    assert.deepStrictEqual(fs.readdirSync(folderOf('Silent')), ['Band - Silent.txt']);
  });

  await t.test('a song with only sheet music does not become one without notes', async () => {
    usdb.login = refused;
    fs.mkdirSync(folderOf('Sheet'));
    fs.writeFileSync(path.join(folderOf('Sheet'), 'score.musicxml'), '<score-partwise/>');
    const meta = { version: 1, id: 'sheet', title: 'Sheet', artist: 'Band' };
    fs.writeFileSync(path.join(folderOf('Sheet'), 'song.json'), JSON.stringify(meta));
    const { refreshSongFolder } = require('../dist/plugins/melodiq/services/scanner.js');
    assert.strictEqual((await refreshSongFolder(folderOf('Sheet')))[0].karaoke, false);
    const job = await download({ usdbId: '123', artist: 'Band', title: 'Sheet' });
    assert.strictEqual(job.status, 'error');
    assert.ok(!fs.existsSync(txtOf('Sheet')));
    assert.ok(!fs.existsSync(asked));
  });

  await t.test('the next try gets the lyrics once USDB answers', async () => {
    Object.assign(usdb, { login: loggedIn, lyrics: page(`#TITLE:New\n#ARTIST:Band\n${NOTES}`) });
    const job = await download({ usdbId: '123', artist: 'Band', title: 'New' });
    assert.strictEqual(job.status, 'done', job.error);
    assert.match(fs.readFileSync(txtOf('New'), 'utf-8'), /: 0 4 60 la/);
  });

  await t.test('without USDB these downloads still end as done', async (t2) => {
    usdb.login = refused;
    const done = async (request) => {
      const job = await download({ artist: 'Band', ...request });
      assert.strictEqual(job.status, 'done', job.error);
      return fs.readFileSync(txtOf(request.title), 'utf-8');
    };
    await t2.test('nobody asked for lyrics', async () => {
      assert.match(await done({ title: 'Plain' }), /#TITLE:Plain/);
    });
    await t2.test('no USDB login is saved', async () => {
      serverConfig.setUsdbCredentials('', '');
      assert.match(await done({ title: 'No login', usdbId: '123' }), /#TITLE:No login/);
    });
    await t2.test('the song has its notes already', async () => {
      addSong('Sung', `#TITLE:Sung\n#ARTIST:Band\n${NOTES}`);
      assert.match(await done({ title: 'Sung', usdbId: '123' }), /: 0 4 60 la/);
    });
    await t2.test('a new recording for a song of the library without notes', async () => {
      addSong('Known', '#TITLE:Known\n#ARTIST:Band\n#BPM:200\n#GAP:0\n');
      const { refreshSongFolder } = require('../dist/plugins/melodiq/services/scanner.js');
      const [{ id }] = await refreshSongFolder(folderOf('Known'));
      const text = await done({ title: 'Known', usdbId: '123', songId: id });
      assert.match(text, /#MP3:Band - Known\.m4a/);
    });
  });
});
