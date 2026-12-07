const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Killed vocal separation: clear error, partial output removed, song marked (#944)', async (t) => {
  const {
    separationExitError,
    toolExitError,
    removePartialSeparationOutputs,
  } = require('../dist/plugins/melodiq/services/separationFailure.js');
  const { runSeparatorJob } = require('../dist/plugins/melodiq/services/separator.js');
  const { parseSongFile } = require('../dist/plugins/melodiq/services/scanner.js');

  await t.test('a SIGKILL gives the out-of-memory hint instead of "code null"', () => {
    const err = separationExitError(null, 'SIGKILL');
    assert.strictEqual(
      err.message,
      'Vocal separation was stopped by the system (probably out of memory, needs ~4 GB RAM)',
    );
    assert.strictEqual(err.reason, 'out-of-memory');
  });

  await t.test('other signals and exit codes name what happened', () => {
    assert.strictEqual(
      separationExitError(null, 'SIGTERM').message,
      'Vocal separation was stopped by signal SIGTERM',
    );
    assert.strictEqual(
      separationExitError(1, null).message,
      'Vocal separation failed with exit code 1',
    );
    assert.strictEqual(separationExitError(1, null).reason, 'failed');
    assert.match(toolExitError('align_lyrics.py', null, 'SIGKILL').message, /out of memory\)$/);
  });

  await t.test(
    'only new files with the output prefix of the audio count as partial output',
    async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-partial-'));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const before = new Set(['Song.mp3', 'Song_(Vocals)_old.mp3']);
      const after = [
        'Song.mp3',
        'Song_(Vocals)_old.mp3',
        'Song_(Instrumental)_UVR-MDX-NET-Inst_HQ_3.mp3',
        'Song.mp4',
        'Other_(Vocals).mp3',
      ];
      for (const f of after) fs.writeFileSync(path.join(dir, f), 'x');
      assert.deepStrictEqual(await removePartialSeparationOutputs(dir, 'Song.mp3', before), [
        'Song_(Instrumental)_UVR-MDX-NET-Inst_HQ_3.mp3',
      ]);
      assert.deepStrictEqual(
        fs.readdirSync(dir).sort(),
        after.filter((f) => !f.includes('Instrumental')).sort(),
      );
    },
  );

  const SEPARATION_FAILURE_FILE = '.separation-failure.json';

  // stubs first in PATH: `audio-separator` runs the script in $SEPARATOR_MODE, `python3` (the
  // whisper check of checkIsInstalled) always succeeds
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-sepfail-'));
  const bin = path.join(tmp, 'bin');
  const songDir = path.join(tmp, 'Band - Song');
  fs.mkdirSync(bin);
  fs.mkdirSync(songDir);
  fs.writeFileSync(
    path.join(bin, 'audio-separator'),
    [
      '#!/bin/sh',
      '[ "$1" = "--version" ] && exit 0',
      'out="$7"',
      'touch "$out/Song_(Instrumental)_UVR-MDX-NET-Inst_HQ_3.mp3"',
      '[ "$SEPARATOR_MODE" = "oom" ] && kill -9 $$',
      'touch "$out/Song_(Vocals)_UVR-MDX-NET-Inst_HQ_3.mp3"',
      'exit 0',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  fs.writeFileSync(path.join(bin, 'python3'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const txtPath = path.join(songDir, 'Song.txt');
  fs.writeFileSync(txtPath, '#TITLE:Song\n#ARTIST:Band\n#MP3:Song.mp3\nE\n');
  fs.writeFileSync(path.join(songDir, 'Song.mp3'), '');
  fs.writeFileSync(path.join(songDir, 'Song.mp4'), '');
  const before = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  t.after(() => {
    process.env.PATH = before.PATH;
    if (before.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = before.MODELS_DIR;
    delete process.env.SEPARATOR_MODE;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const separate = async () => {
    const job = {
      jobId: `sep-${Date.now()}`,
      type: 'separate',
      songDir,
      audioFile: 'Song.mp3',
      txtFile: 'Song.txt',
      safeName: 'Song',
      status: 'pending',
      progress: 0,
      log: [],
      error: null,
    };
    await runSeparatorJob(job);
    return job;
  };

  await t.test('an OOM-killed run fails with the hint, cleans up and marks the song', async () => {
    process.env.SEPARATOR_MODE = 'oom';
    const job = await separate();
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /stopped by the system \(probably out of memory, needs ~4 GB RAM\)/);
    assert.doesNotMatch(job.error, /code null/);
    assert.strictEqual(job.failure.reason, 'out-of-memory');
    assert.deepStrictEqual(fs.readdirSync(songDir).sort(), [
      SEPARATION_FAILURE_FILE,
      'Song.mp3',
      'Song.mp4',
      'Song.txt',
    ]);
    const song = await parseSongFile(txtPath);
    assert.strictEqual(song.hasSeparation, false);
    assert.strictEqual(song.separationFailure.reason, 'out-of-memory');
    assert.strictEqual(song.separationFailure.message, job.error);
  });

  await t.test('a successful retry removes the mark', async () => {
    process.env.SEPARATOR_MODE = 'ok';
    const job = await separate();
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
    assert.ok(!fs.existsSync(path.join(songDir, SEPARATION_FAILURE_FILE)));
    const song = await parseSongFile(txtPath);
    assert.strictEqual(song.hasSeparation, true);
    assert.strictEqual(song.separationFailure, undefined);
  });
});
