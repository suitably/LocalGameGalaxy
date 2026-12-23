const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MODEL = 'UVR-MDX-NET-Inst_HQ_3';
const stem = (name, kind) => `${name}_(${kind})_${MODEL}.mp3`;
const txtOf = (title, ...headers) =>
  `#TITLE:${title}\n#ARTIST:Queen\n${headers.map((h) => `#${h}\n`).join('')}#BPM:120\n#GAP:0\n: 0 4 60 La\nE\n`;
/** The `.txt` of a separated song, as the separator writes it. */
const separatedTxt = (title, name) =>
  txtOf(
    title,
    `MP3:${stem(name, 'Instrumental')}`,
    `VOCALS:${stem(name, 'Vocals')}`,
    `INSTRUMENTAL:${stem(name, 'Instrumental')}`,
    `ORIGINAL:${name}.mp3`,
  );

// Fake programs: `audio-separator` names its output like the real one and writes only what
// $SEPARATOR_WRITES lists; `python3` notes the audio file it should align the lyrics to.
test('Separation and AI sync keep to the stems of their own song (#1336)', async (t) => {
  const { runSeparatorJob } = require('../dist/plugins/melodiq/services/separator.js');
  const { headerValue } = require('../dist/plugins/melodiq/services/ultrastarTxt.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-shared-jobs-'));
  const bin = path.join(tmp, 'bin');
  const aligned = path.join(tmp, 'aligned');
  fs.mkdirSync(bin);
  const stub = (name, ...lines) =>
    fs.writeFileSync(path.join(bin, name), ['#!/bin/sh', ...lines, ''].join('\n'), { mode: 0o755 });
  stub(
    'audio-separator',
    '[ "$1" = "--version" ] && exit 0',
    'base=$(basename "$1" .mp3 | sed -E \'s/[<>:"\\\\|?*]/_/g; s/_+/_/g; s/^[_. ]+//; s/[_. ]+$//\')',
    `for s in $SEPARATOR_WRITES; do echo new > "$7/\${base}_($s)_${MODEL}.mp3"; done`,
  );
  stub('python3', `[ "$1" = "-c" ] || basename "$3" > "${aligned}"`);

  const env = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  process.env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  t.after(() => {
    process.env.PATH = env.PATH;
    if (env.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = env.MODELS_DIR;
    delete process.env.SEPARATOR_WRITES;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** A song folder with these files: `.txt` files by content, audio files with old content. */
  const folder = (name, audio, txts) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir);
    for (const file of audio) fs.writeFileSync(path.join(dir, file), 'old');
    for (const [file, txt] of Object.entries(txts)) fs.writeFileSync(path.join(dir, file), txt);
    return dir;
  };
  const run = async (type, songDir, name, more = {}) => {
    const job = {
      jobId: `${type}-${name}`,
      type,
      songDir,
      audioFile: `${name}.mp3`,
      txtFile: `${name}.txt`,
      safeName: name,
      status: 'pending',
      progress: 0,
      log: [],
      error: null,
      ...more,
    };
    await runSeparatorJob(job);
    return job;
  };
  const separate = (songDir, name, writes = 'Instrumental Vocals') => {
    process.env.SEPARATOR_WRITES = writes;
    return run('separate', songDir, name);
  };
  const stemsIn = (dir, name) => {
    const txt = fs.readFileSync(path.join(dir, `${name}.txt`), 'utf-8');
    return ['VOCALS', 'INSTRUMENTAL', 'MP3', 'ORIGINAL'].map((h) => headerValue(txt, h));
  };
  const stemsOf = (name, original = name) => [
    stem(name, 'Vocals'),
    stem(name, 'Instrumental'),
    stem(name, 'Instrumental'),
    `${original}.mp3`,
  ];
  const audioOf = (name) => [`${name}.mp3`, stem(name, 'Vocals'), stem(name, 'Instrumental')];
  const twoSongs = (name) =>
    folder(name, ['a.mp3', ...audioOf('z')], {
      'a.txt': txtOf('A', 'MP3:a.mp3'),
      'z.txt': separatedTxt('Z', 'z'),
    });

  await t.test('a separated song gets its own stems, not those of the other one', async () => {
    const dir = twoSongs('separate');
    const job = await separate(dir, 'a');
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
    assert.deepStrictEqual(stemsIn(dir, 'a'), stemsOf('a'));
    assert.deepStrictEqual(stemsIn(dir, 'z'), stemsOf('z'));
  });

  await t.test('separating a song again takes the stems it overwrote', async () => {
    const dir = twoSongs('again');
    await separate(dir, 'a');
    const job = await separate(dir, 'a');
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
    assert.deepStrictEqual(stemsIn(dir, 'a'), stemsOf('a'));
  });

  await t.test('a run that wrote only one stem fails, whatever else is there', async () => {
    const dir = twoSongs('one-stem');
    // stems of an earlier run that this one did not write again
    fs.writeFileSync(path.join(dir, stem('a', 'Vocals')), 'old');
    const job = await separate(dir, 'a', 'Instrumental');
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /Could not locate output/);
    assert.deepStrictEqual(stemsIn(dir, 'a'), ['', '', 'a.mp3', '']);
    assert.ok(!fs.existsSync(path.join(dir, stem('a', 'Instrumental'))), 'partial output is gone');
    assert.ok(fs.existsSync(path.join(dir, stem('z', 'Instrumental'))));
  });

  await t.test('a name that audio-separator cleans, and one that contains a stem', async () => {
    const name = 'Who?__Vocals (Live).';
    const dir = folder('cleaned', [`${name}.mp3`, ...audioOf('z')], {
      [`${name}.txt`]: txtOf('Who', `MP3:${name}.mp3`),
      'z.txt': separatedTxt('Z', 'z'),
    });
    const failed = await separate(dir, name, 'Instrumental');
    assert.strictEqual(failed.status, 'error');
    assert.ok(!fs.readdirSync(dir).includes(stem('Who_Vocals (Live)', 'Instrumental')));
    const job = await separate(dir, name);
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
    assert.deepStrictEqual(stemsIn(dir, name), stemsOf('Who_Vocals (Live)', name));
  });

  const alignedTo = async (dir, name, more) => {
    fs.rmSync(aligned, { force: true });
    const job = await run('full-sync', dir, name, more);
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
    return fs.readFileSync(aligned, 'utf-8').trim();
  };

  await t.test('AI sync of a song without stems uses its own audio', async () => {
    const dir = twoSongs('sync');
    assert.strictEqual(await alignedTo(dir, 'a'), 'a.mp3');
    assert.strictEqual(await alignedTo(dir, 'z'), stem('z', 'Vocals'));
  });

  await t.test('also when the job was queued with vocals that are another song’s', async () => {
    const dir = twoSongs('sync-queued');
    assert.strictEqual(await alignedTo(dir, 'a', { vocalsFile: stem('z', 'Vocals') }), 'a.mp3');
  });

  await t.test('AI sync still finds vocals no other song names, and shared ones', async () => {
    const alone = folder('sync-alone', audioOf('a'), { 'a.txt': txtOf('A', 'MP3:a.mp3') });
    assert.strictEqual(await alignedTo(alone, 'a'), stem('a', 'Vocals'));
    const duet = folder('sync-duet', audioOf('a'), {
      'a.txt': separatedTxt('Solo', 'a'),
      'duet.txt': txtOf('Duet', 'MP3:a.mp3'),
    });
    assert.strictEqual(await alignedTo(duet, 'duet', { audioFile: 'a.mp3' }), stem('a', 'Vocals'));
  });
});
