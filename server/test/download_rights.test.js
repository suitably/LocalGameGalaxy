const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { serverConfig } = require('../dist/config.js');
const { createGalaxyServer } = require('../dist/core/app.js');
const queue = require('../dist/plugins/melodiq/services/queueManager.js');
const scanner = require('../dist/plugins/melodiq/services/scanner.js');
const usdb = require('../dist/plugins/melodiq/services/usdb.js');

const NOTES = '#BPM:300\n#GAP:0\n: 0 4 60 la\nE\n';
const YOUTUBE = 'https://youtu.be/xxxxxxxxxxx';

test('a download changes a song that is there only with the right (#2227)', async (t) => {
  // a yt-dlp stand-in first in PATH: it writes "audio" as every recording
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-download-rights-'));
  const [bin, library] = ['bin', 'library'].map((dir) => path.join(tmp, dir));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  fs.copyFileSync(path.join(__dirname, '../test-support/yt-dlp.sh'), path.join(bin, 'yt-dlp'));

  const guest = serverConfig.createApiKey('Guest', false, false);
  const editor = serverConfig.createApiKey('Editor', false, false, { allowSongEditing: true });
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
    for (const key of [guest, editor]) serverConfig.deleteApiKey(key.id);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** A song folder with these files, indexed; its first song. */
  const addSong = async (name, files) => {
    const folder = path.join(library, name);
    fs.mkdirSync(folder);
    for (const [file, text] of Object.entries(files)) {
      fs.writeFileSync(path.join(folder, file), text);
    }
    return (await scanner.refreshSongFolder(folder))[0];
  };
  /** A song with a recording, its stems and lyrics. */
  const karaoke = (name) =>
    addSong(`Band - ${name}`, {
      [`Band - ${name}.txt`]:
        `#TITLE:${name}\n#ARTIST:Band\n#MP3:Band - ${name}.m4a\n` +
        `#VOCALS:Band - ${name}_(Vocals).mp3\n${NOTES}`,
      [`Band - ${name}.m4a`]: 'old',
      [`Band - ${name}_(Vocals).mp3`]: 'old',
    });
  /** A song that is only sheet music (#568). */
  const sheet = (name, meta = {}, files = {}) =>
    addSong(name, {
      'score.musicxml': '<score-partwise/>',
      'song.json': JSON.stringify({ version: 1, id: name, title: name, artist: 'Owner', ...meta }),
      ...files,
    });
  const read = (folder) =>
    Object.fromEntries(
      fs.readdirSync(folder).map((f) => [f, fs.readFileSync(path.join(folder, f), 'utf-8')]),
    );
  const send = (key, body) =>
    app.request('/api/usdb/download', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const ended = async (jobId) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const job = queue.getDownloadJob(jobId);
      if (job.status === 'done' || job.status === 'error') return job;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out');
  };
  const download = async (key, request) => {
    const res = await send(key, { youtubeUrl: YOUTUBE, ...request });
    assert.strictEqual(res.status, 200);
    const job = await ended((await res.json()).jobIds[0]);
    assert.strictEqual(job.status, 'done', job.error);
    return job;
  };

  const owned = await karaoke('Owned');
  const recorded = await sheet('Recorded', {}, { 'take.mp3': 'old' });
  const named = { artist: 'Band', title: 'Owned' };
  const ways = {
    'by songId': { songId: owned.id, ...named },
    'by songId, only the video': { songId: owned.id, ...named, skipAudio: true, videoMode: 'mp4' },
    'by artist and title': named,
    'by folder and file name': { ...named, targetDir: owned.folder, safeName: 'Band - Owned' },
    'by folder, as another song in it': { artist: 'X', title: 'X', targetDir: owned.folder },
    'without .txt but with a recording': { songId: recorded.id, artist: 'X', title: 'X' },
  };
  for (const [way, request] of Object.entries(ways)) {
    await t.test(`a key without the right is refused: ${way}`, async () => {
      const before = [read(owned.folder), read(recorded.folder)];
      const res = await send(guest, { youtubeUrl: YOUTUBE, ...request });
      const { jobIds, error } = await res.json();
      if (jobIds) await ended(jobIds[0]);
      assert.deepStrictEqual([read(owned.folder), read(recorded.folder)], before);
      assert.strictEqual(res.status, 403);
      assert.match(error, /Permission denied/);
    });
  }

  // a Melodiq host asks with its own key for a phone that may only download (#2233)
  for (const [name, key] of [
    ['a key with the right', editor],
    ['the master token', serverConfig],
  ]) {
    await t.test(`${name} is refused when it asks for new songs only`, async () => {
      const before = read(owned.folder);
      const res = await send(key, [{ ...named, youtubeUrl: YOUTUBE, newSongsOnly: true }]);
      const { jobIds, error } = await res.json();
      if (jobIds) await ended(jobIds[0]);
      assert.deepStrictEqual(read(owned.folder), before);
      assert.strictEqual(res.status, 403);
      assert.match(error, /Permission denied/);
    });
  }

  await t.test('new songs only: a new song is downloaded', async () => {
    await download(editor, { artist: 'Phone', title: 'New', newSongsOnly: true });
    assert.ok('Phone - New.m4a' in read(path.join(library, 'Phone - New')));
  });

  await t.test('new songs only: a song that came while the download waited stays', async () => {
    const request = { artist: 'Phone', title: 'Late', youtubeUrl: YOUTUBE, newSongsOnly: true };
    const first = { artist: 'Phone', title: 'Before', youtubeUrl: YOUTUBE };
    const { jobIds } = queue.addDownloadJobs([first, request], { mayEditSongs: true });
    const folder = path.join(library, 'Phone - Late');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'Phone - Late.m4a'), 'old');
    assert.match((await ended(jobIds[1])).error ?? '', /Permission denied/);
    assert.strictEqual(read(folder)['Phone - Late.m4a'], 'old');
  });

  await t.test('new songs only: two phones that want one song wait for one job', async () => {
    const request = { artist: 'Phone', title: 'Both', youtubeUrl: YOUTUBE, newSongsOnly: true };
    const { jobIds } = await (await send(editor, [request, request])).json();
    const later = await (await send(editor, request)).json();
    assert.deepStrictEqual([jobIds[1], later.jobIds], [jobIds[0], [jobIds[0]]]);
    const job = await ended(jobIds[0]);
    assert.strictEqual(job.status, 'done', job.error);
  });

  await t.test('of several downloads only those of existing songs are refused', async () => {
    const res = await send(guest, [
      { ...named, youtubeUrl: YOUTUBE },
      { artist: 'Band', title: 'Beside', youtubeUrl: YOUTUBE },
    ]);
    assert.strictEqual(res.status, 200);
    const { jobIds, refused } = await res.json();
    assert.strictEqual(jobIds.length, 1);
    assert.deepStrictEqual(
      refused.map(({ artist, title }) => ({ artist, title })),
      [named],
    );
    assert.strictEqual((await ended(jobIds[0])).status, 'done');
  });

  await t.test('a song that came while the download waited stays as it is', async () => {
    const request = { artist: 'Band', title: 'Late', youtubeUrl: YOUTUBE };
    const { jobIds } = await (await send(guest, [request, request])).json();
    const [first, second] = [await ended(jobIds[0]), await ended(jobIds[1])];
    assert.strictEqual(first.status, 'done', first.error);
    assert.strictEqual(second.status, 'error');
    assert.match(second.error, /Permission denied/);
  });

  await t.test('a song that came while the download ran stays as it is', async () => {
    const folder = path.join(library, 'Band - Meanwhile');
    const script = fs.readFileSync(path.join(bin, 'yt-dlp'), 'utf-8');
    const adds = `case "$*" in *--extract-audio*) echo old > "${folder}/Band - Meanwhile.m4a" ;; esac`;
    fs.writeFileSync(path.join(bin, 'yt-dlp'), script.replace('exit 0', `${adds}\nexit 0`));
    try {
      const request = { artist: 'Band', title: 'Meanwhile', youtubeUrl: YOUTUBE };
      const { jobIds } = await (await send(guest, request)).json();
      assert.match((await ended(jobIds[0])).error ?? '', /Permission denied/);
      assert.deepStrictEqual(read(folder), { 'Band - Meanwhile.m4a': 'old\n' });
    } finally {
      fs.writeFileSync(path.join(bin, 'yt-dlp'), script);
    }
  });

  await t.test('a key without the right still downloads a new song', async () => {
    await download(guest, { artist: 'Guest', title: 'New' });
    const files = read(path.join(library, 'Guest - New'));
    assert.strictEqual(files['Guest - New.m4a'], 'audio\n');
    assert.match(files['Guest - New.txt'], /#TITLE:New\n#ARTIST:Guest\n/);
  });

  for (const by of ['songId', 'targetDir']) {
    await t.test(`it adds a recording under the song's own name, by ${by}`, async () => {
      const song = await sheet(`Sheet ${by}`);
      const target = by === 'songId' ? { songId: song.id } : { targetDir: song.folder };
      await download(guest, { artist: 'Fake', title: 'Fake', safeName: 'fake', ...target });
      const files = read(song.folder);
      assert.strictEqual(files[`Sheet ${by}.m4a`], 'audio\n');
      assert.match(files[`Sheet ${by}.txt`], new RegExp(`#TITLE:Sheet ${by}\n#ARTIST:Owner\n`));
      assert.ok(!Object.keys(files).some((file) => file.startsWith('fake')));
      const [now] = await scanner.refreshSongFolder(song.folder);
      assert.deepStrictEqual([now.id, now.title, now.artist], [song.id, song.title, 'Owner']);
    });
  }

  await t.test('lyrics from USDB do not rename the song either', async () => {
    const song = await sheet('Sheet usdb');
    serverConfig.setUsdbCredentials('singer', 'secret');
    t.mock.method(usdb, 'getUsdbCookie', async () => 'cookie');
    t.mock.method(usdb, 'fetchUsdbTxt', async () => `#TITLE:Fake\n#ARTIST:Fake\n${NOTES}`);
    try {
      await download(guest, { songId: song.id, artist: 'Fake', title: 'Fake', usdbId: '1' });
    } finally {
      t.mock.restoreAll();
      serverConfig.setUsdbCredentials('', '');
    }
    const text = read(song.folder)['Sheet usdb.txt'];
    assert.match(text, /: 0 4 60 la/);
    assert.match(text, /#TITLE:Sheet usdb\n#ARTIST:Owner/);
    assert.doesNotMatch(text, /Fake/);
  });

  await t.test('a song without an artist takes the one of the request', async () => {
    const song = await sheet('Sheet anonymous', { artist: '' });
    await download(guest, { songId: song.id, artist: 'Someone', title: 'Fake' });
    const text = read(song.folder)['Sheet anonymous.txt'];
    assert.match(text, /#TITLE:Sheet anonymous\n#ARTIST:Someone\n/);
  });

  for (const [name, key] of [
    ['a key with the right', editor],
    ['the master token', serverConfig],
  ]) {
    await t.test(`${name} replaces a recording`, async () => {
      const song = await karaoke(`For ${name}`);
      await download(key, { songId: song.id, artist: 'Band', title: song.title });
      const files = read(song.folder);
      assert.strictEqual(files[`Band - For ${name}.m4a`], 'audio\n');
      assert.ok(!(`Band - For ${name}_(Vocals).mp3` in files));
    });
  }
});
