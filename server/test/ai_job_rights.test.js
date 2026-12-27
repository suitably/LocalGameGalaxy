const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Stand-ins: the aligner rewrites its copy of the text, the separator writes two stems
const STUBS = {
  python3: ['[ "$1" = "-c" ] && exit 0', 'sed -i \'s/^: 0 4/: 7 4/\' "$2"'],
  'audio-separator': [
    'name=$(basename "$1"); name="${name%.*}"',
    'echo i > "$7/${name}_(Instrumental)_m.mp3"; echo v > "$7/${name}_(Vocals)_m.mp3"',
  ],
};

const STEMS = ['#MP3:s (Instrumental).mp3', '#VOCALS:s (Vocals).mp3', '#ORIGINAL:s.mp3'];
const NOTES = ['#BPM:300', '#GAP:0', ': 0 4 60 la', 'E', ''];

test('AI jobs that change a song need the right to edit songs (#2232)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');
  const {
    addOrUpdateSongInCache,
    parseSongFile,
  } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-ai-rights-'));
  const [bin, library] = ['bin', 'library'].map((d) => path.join(tmp, d));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  for (const [name, lines] of Object.entries(STUBS)) {
    const script = ['#!/bin/sh', '[ "$1" = "--version" ] && exit 0', ...lines, ''];
    fs.writeFileSync(path.join(bin, name), script.join('\n'), { mode: 0o755 });
  }
  const env = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  process.env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  const guest = serverConfig.createApiKey('Guest', false, false);
  const remover = serverConfig.createApiKey('Remover', false, true);
  const editor = serverConfig.createApiKey('Editor', false, false, { allowSongEditing: true });
  const manager = serverConfig.createApiKey('Manager', true, false);
  t.after(() => {
    process.env.PATH = env.PATH;
    if (env.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = env.MODELS_DIR;
    for (const key of [guest, remover, editor, manager]) serverConfig.deleteApiKey(key.id);
    serverConfig.removeDirectory(library);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** A song in its own folder; `content` is what its folder holds, to compare it later. */
  const addSong = async (title, headers, files) => {
    const dir = path.join(library, `Band - ${title}`);
    const txtPath = path.join(dir, `${title}.txt`);
    fs.mkdirSync(dir);
    for (const file of files) fs.writeFileSync(path.join(dir, file), `old ${file}`);
    const lines = [`#TITLE:${title}`, '#ARTIST:Band', ...headers, ...NOTES];
    fs.writeFileSync(txtPath, lines.join('\n'));
    await addOrUpdateSongInCache(txtPath);
    const { id } = await parseSongFile(txtPath);
    const content = () =>
      Object.fromEntries(
        fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf-8')]),
      );
    return { id, dir, txtPath, content };
  };
  const separated = (title) =>
    addSong(title, STEMS, ['s.mp3', 's (Instrumental).mp3', 's (Vocals).mp3']);
  const plain = (title) => addSong(title, ['#MP3:s.mp3'], ['s.mp3']);

  const start = async (key, ...jobs) => {
    const res = await app.request('/api/separator/job', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(jobs),
    });
    return { status: res.status, ...(await res.json()) };
  };
  const finished = async (jobId) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const job = queue.getSeparatorJob(jobId);
      if (job.status === 'done' || job.status === 'error') return job;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${jobId}`);
  };
  const refused = async (key, job) => {
    const res = await start(key, job);
    assert.strictEqual(res.status, 403, `${key.name} ${JSON.stringify(job)}`);
    assert.match(res.error, /Permission denied/);
  };

  const owned = await separated('Owned');
  const before = owned.content();

  await t.test('an AI sync and a new separation are refused without it', async () => {
    for (const key of [guest, remover]) {
      await refused(key, { songId: owned.id, type: 'full-sync' });
      await refused(key, { songId: owned.id, type: 'separate' });
      await refused(key, { songId: owned.id });
    }
    await refused(guest, { songId: 'nope', type: 'full-sync' });
    assert.deepStrictEqual(owned.content(), before);
  });

  await t.test('a song whose mix was replaced by hand counts as separated too', async () => {
    const headers = ['#MP3:mix (Karaoke).mp3', '#ORIGINAL:s.mp3'];
    const song = await addSong('Karaoke', headers, ['s.mp3', 'mix (Karaoke).mp3']);
    await refused(guest, { songId: song.id, type: 'separate' });
  });

  await t.test('folder and files in the request do not get around it', async () => {
    const files = { songDir: owned.dir, audioFile: 's.mp3', txtFile: 'Owned.txt' };
    const unknown = await start(guest, { ...files, songId: 'x', type: 'separate' });
    assert.strictEqual(unknown.status, 400);

    const other = await plain('Other');
    const { status, jobIds } = await start(guest, { ...files, songId: other.id });
    assert.strictEqual(status, 200);
    const job = await finished(jobIds[0]);
    assert.strictEqual(job.songDir, other.dir, 'the job is for the song of the id');
    assert.strictEqual(job.txtFile, 'Other.txt');
    assert.deepStrictEqual(owned.content(), before);
  });

  await t.test('a first separation stays open to every key', async () => {
    const song = await plain('First');
    const res = await start(guest, { songId: song.id, type: 'separate' }, { songId: owned.id });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.jobIds.length, 1);
    assert.deepStrictEqual(
      res.refused.map((r) => r.songId),
      [owned.id],
    );
    const job = await finished(res.jobIds[0]);
    assert.strictEqual(job.status, 'done', job.error);
    assert.strictEqual((await parseSongFile(song.txtPath)).hasSeparation, true);
  });

  await t.test('a job that waited while the song got stems changes nothing', async () => {
    const song = await plain('Twice');
    const job = { songId: song.id, type: 'separate' };
    const { jobIds } = await start(guest, job, job);
    assert.strictEqual(jobIds.length, 2);
    assert.strictEqual((await finished(jobIds[0])).status, 'done');
    const after = song.content();
    const second = await finished(jobIds[1]);
    assert.strictEqual(second.status, 'error');
    assert.match(second.error, /Permission denied/);
    assert.strictEqual(second.failure, undefined, 'the song did not fail');
    assert.deepStrictEqual(song.content(), after);
  });

  await t.test('the right key, a management key included, may do both', async () => {
    for (const [title, key] of [
      ['By editor', editor],
      ['By manager', manager],
    ]) {
      const song = await separated(title);
      for (const type of ['full-sync', 'separate']) {
        const { status, jobIds } = await start(key, { songId: song.id, type });
        assert.strictEqual(status, 200);
        const job = await finished(jobIds[0]);
        assert.strictEqual(job.status, 'done', job.error);
      }
      const txt = fs.readFileSync(song.txtPath, 'utf-8');
      assert.match(txt, /^: 7 4 60 la$/m);
      assert.match(txt, /#VOCALS:s_\(Vocals\)_m\.mp3/);
    }
  });
});
