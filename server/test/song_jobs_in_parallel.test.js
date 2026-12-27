const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Shell helper of the stubs: marks `<name>-started`, then waits until the test opens `<name>`. */
const GATE = [
  'gate() {',
  '  [ -e "$JOB_GATES/$1-closed" ] || return 0',
  '  touch "$JOB_GATES/$1-started"',
  '  while [ -e "$JOB_GATES/$1-closed" ]; do sleep 0.02; done',
  '}',
];

// They read and write at the same moments as the real tools: the aligner reads the `.txt` first
// and writes all of it at the end. yt-dlp keeps a file that is already there and succeeds; what it
// downloads names the URL.
const STUBS = {
  'yt-dlp': [
    'out=""; prev=""',
    'for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done',
    'case "$*" in *--write-thumbnail*) echo cover > "$out.jpg"; exit 0 ;; esac',
    '[ -e "$out" ] && { echo "[download] $out has already been downloaded"; exit 0; }',
    'case "$*" in',
    '  *--extract-audio*) gate audio; echo "audio of $prev" > "$out" ;;',
    '  *--merge-output-format*v=broken*) echo half > "$out.part"; exit 1 ;;',
    '  *--merge-output-format*v=nothing*) ;;',
    '  *--merge-output-format*) gate video; echo "video of $prev" > "$out" ;;',
    'esac',
  ],
  python3: [
    '[ "$1" = "-c" ] && exit 0',
    'text=$(cat "$2")',
    'gate sync',
    'printf "%s\\n" "$text" | sed -e "s/^#GAP:.*/#GAP:777/" -e "s/^: 0 /: 9 /" > "$2"',
  ],
  'audio-separator': [
    '[ "$1" = "--version" ] && exit 0',
    'gate separate',
    'name=$(basename "$1"); name="${name%.*}"',
    'echo i > "$7/${name}_(Instrumental)_m.mp3"; echo v > "$7/${name}_(Vocals)_m.mp3"',
  ],
};

const TXT = [
  '#TITLE:Song',
  '#ARTIST:Band',
  '#MP3:s.mp3',
  '#VIDEO:old.mp4',
  '#BACKGROUND:bg.jpg',
  '#BPM:300',
  '#GAP:0',
  ': 0 4 60 la',
  'E',
  '',
].join('\n');

test('Jobs and edits of one song at the same time keep each other (#1299)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    addOrUpdateSongInCache,
    getSongCache,
  } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-parallel-'));
  const bin = path.join(tmp, 'bin');
  const gates = path.join(tmp, 'gates');
  const library = path.join(tmp, 'library');
  for (const dir of [bin, gates, library]) fs.mkdirSync(dir);
  for (const [name, lines] of Object.entries(STUBS)) {
    const script = ['#!/bin/sh', '[ "$1" = "--version" ] && exit 0', ...GATE, ...lines, ''];
    fs.writeFileSync(path.join(bin, name), script.join('\n'), { mode: 0o755 });
  }
  const env = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  const autoVocalSeparation = serverConfig.autoVocalSeparation;
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  process.env.JOB_GATES = gates;

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  serverConfig.autoVocalSeparation = false;
  t.after(() => {
    process.env.PATH = env.PATH;
    if (env.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = env.MODELS_DIR;
    delete process.env.JOB_GATES;
    serverConfig.removeDirectory(library);
    serverConfig.autoVocalSeparation = autoVocalSeparation;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const authorization = { Authorization: `Bearer ${serverConfig.token}` };
  const send = async (method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: { ...authorization, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.strictEqual(res.status, 200, `${method} ${url}`);
    return res.json();
  };
  const until = async (check, what) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const value = await check();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${what}`);
  };
  const close = (gate) => fs.writeFileSync(path.join(gates, `${gate}-closed`), '');
  const started = (gate) =>
    until(() => fs.existsSync(path.join(gates, `${gate}-started`)), `${gate} starts`);
  const open = (gate) => {
    fs.rmSync(path.join(gates, `${gate}-closed`));
    fs.rmSync(path.join(gates, `${gate}-started`), { force: true });
  };

  // a failed test must not leave the queue waiting for the next ones
  t.afterEach(() => {
    for (const f of fs.readdirSync(gates)) fs.rmSync(path.join(gates, f));
  });

  let count = 0;
  /** A song in its own folder; `files` are its media next to the `.txt`. */
  const newSong = async (txt = TXT, files = ['s.mp3', 'old.mp4', 'bg.jpg']) => {
    const dir = path.join(library, `Band - Song ${++count}`);
    fs.mkdirSync(dir);
    for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');
    const txtPath = path.join(dir, 's.txt');
    fs.writeFileSync(txtPath, txt);
    const { id } = await addOrUpdateSongInCache(txtPath);
    return {
      id,
      dir,
      read: (file) => fs.readFileSync(path.join(dir, file), 'utf-8').trim(),
      lines: () => fs.readFileSync(txtPath, 'utf-8').split('\n'),
      cached: () => getSongCache().find((s) => s.txtPath === txtPath),
    };
  };
  const finished = (url) =>
    until(async () => {
      const job = await send('GET', url);
      return (job.status === 'done' || job.status === 'error') && job;
    }, url);
  /** Starts "change video"; resolves to a function that waits for its end. */
  const changeVideo = async (song, request = {}, status = 'done') => {
    const { jobIds } = await send('POST', '/api/usdb/download', [
      {
        songId: song.id,
        videoMode: 'mp4',
        youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
        skipAudio: true,
        ...request,
      },
    ]);
    return async () => {
      const job = await finished(`/api/usdb/status/${jobIds[0]}`);
      assert.strictEqual(job.status, status, job.error);
      return job;
    };
  };
  const startAiJob = async (song, type) => {
    const { jobIds } = await send('POST', '/api/separator/job', [{ songId: song.id, type }]);
    return () => finished(`/api/separator/status/${jobIds[0]}`);
  };
  const assertHas = (song, ...expected) => {
    const lines = song.lines();
    for (const line of expected) assert.ok(lines.includes(line), `${line} in\n${lines.join('\n')}`);
  };

  await t.test('an AI sync that finishes during a video download stays', async () => {
    const song = await newSong();
    close('video');
    const videoDone = await changeVideo(song);
    await started('video');
    assert.strictEqual((await (await startAiJob(song, 'full-sync'))()).status, 'done');
    open('video');
    await videoDone();
    assertHas(song, '#GAP:777', ': 9 4 60 la', '#VIDEO:s.mp4', '#MP3:s.mp3', '#BACKGROUND:bg.jpg');
    assert.strictEqual(song.lines().filter((l) => l.startsWith('#VIDEO:')).length, 1);
  });

  await t.test('a separation that finishes during a video download stays', async () => {
    const song = await newSong();
    close('video');
    const videoDone = await changeVideo(song);
    await started('video');
    assert.strictEqual((await (await startAiJob(song, 'separate'))()).status, 'done');
    open('video');
    await videoDone();
    assertHas(
      song,
      '#MP3:s_(Instrumental)_m.mp3',
      '#VOCALS:s_(Vocals)_m.mp3',
      '#INSTRUMENTAL:s_(Instrumental)_m.mp3',
      '#ORIGINAL:s.mp3',
      '#VIDEO:s.mp4',
    );
  });

  await t.test('a text saved during a video download stays', async () => {
    const song = await newSong();
    close('video');
    const videoDone = await changeVideo(song);
    await started('video');
    await send('PUT', `/api/songs/${song.id}/txt`, { txtContent: TXT.replace('la', 'edited') });
    open('video');
    await videoDone();
    assertHas(song, ': 0 4 60 edited', '#VIDEO:s.mp4');
  });

  await t.test('an AI sync keeps the video set while it ran', async () => {
    const song = await newSong();
    close('sync');
    const syncDone = await startAiJob(song, 'full-sync');
    await started('sync');
    await (
      await changeVideo(song)
    )();
    open('sync');
    assert.strictEqual((await syncDone()).status, 'done');
    assertHas(song, '#GAP:777', ': 9 4 60 la', '#VIDEO:s.mp4', '#MP3:s.mp3');
    assert.strictEqual(song.cached().gap, 777);
  });

  await t.test('an AI sync reports lyrics saved while it ran and keeps them', async () => {
    const song = await newSong();
    close('sync');
    const syncDone = await startAiJob(song, 'full-sync');
    await started('sync');
    const edited = TXT.replace('la', 'edited');
    await send('PUT', `/api/songs/${song.id}/txt`, { txtContent: edited });
    open('sync');
    const job = await syncDone();
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /lyrics were changed/);
    assert.strictEqual(song.lines().join('\n'), edited);
  });

  for (const type of ['full-sync', 'separate']) {
    await t.test(`${type} of a recording replaced meanwhile is not applied`, async () => {
      const gate = type === 'separate' ? 'separate' : 'sync';
      const song = await newSong();
      close(gate);
      const aiDone = await startAiJob(song, type);
      await started(gate);
      await (
        await changeVideo(song, { skipAudio: false })
      )();
      open(gate);
      const job = await aiDone();
      assert.strictEqual(job.status, 'error');
      assert.match(job.error, /audio was replaced/);
      assertHas(song, '#MP3:s.m4a', '#VIDEO:s.mp4', '#GAP:0', ': 0 4 60 la');
    });
  }

  for (const type of ['full-sync', 'separate']) {
    await t.test(`${type} is not applied when the replaced recording's file stays`, async () => {
      const gate = type === 'separate' ? 'separate' : 'sync';
      const song = await newSong(TXT.replace('s.mp3', 'track.mp3'), ['track.mp3', 'old.mp4']);
      close(gate);
      const aiDone = await startAiJob(song, type);
      await started(gate);
      await (
        await changeVideo(song, { skipAudio: false })
      )();
      open(gate);
      const job = await aiDone();
      assert.strictEqual(job.status, 'error');
      assert.match(job.error, /audio was replaced/);
      assertHas(song, '#MP3:s.m4a', '#VIDEO:s.mp4', '#GAP:0', ': 0 4 60 la');
    });
  }

  await t.test(
    'stems made during an audio download go with the old recording (#1322)',
    async () => {
      const song = await newSong();
      close('audio');
      const audioDone = await changeVideo(song, { skipAudio: false });
      await started('audio');
      assert.strictEqual((await (await startAiJob(song, 'separate'))()).status, 'done');
      assert.strictEqual(song.cached().hasSeparation, true);
      open('audio');
      await audioDone();
      assertHas(song, '#MP3:s.m4a');
      assert.strictEqual(song.cached().hasSeparation, false);
      assert.deepStrictEqual(
        fs.readdirSync(song.dir).filter((f) => /_\((Vocals|Instrumental)\)/.test(f)),
        [],
      );
    },
  );

  await t.test('a #VIDEO removed during an audio download stays removed', async () => {
    const song = await newSong();
    close('audio');
    const audioDone = await changeVideo(song, { skipAudio: false, videoMode: 'none' });
    await started('audio');
    const txtContent = TXT.replace('#VIDEO:old.mp4\n', '');
    await send('PUT', `/api/songs/${song.id}/txt`, { txtContent });
    open('audio');
    await audioDone();
    assertHas(song, '#MP3:s.m4a');
    assert.ok(!song.lines().some((l) => l.startsWith('#VIDEO:')));
  });

  for (const audio of ['v=aaaaaaaaaaa', 'missing.mp3']) {
    await t.test(`keeping the audio keeps #MP3:${audio} without an audio file`, async () => {
      const song = await newSong(TXT.replace('s.mp3', audio), ['old.mp4']);
      await (
        await changeVideo(song)
      )();
      assertHas(song, `#MP3:${audio}`, '#VIDEO:s.mp4');
    });
  }

  await t.test('keeping the audio ignores a wrong file name of an older client', async () => {
    const song = await newSong();
    await (
      await changeVideo(song, {
        songId: undefined,
        artist: 'Band',
        title: 'Song',
        targetDir: song.dir,
        safeName: 's',
        audioFile: 'media',
      })
    )();
    assertHas(song, '#MP3:s.mp3');
    assert.strictEqual(song.cached().audio, path.join(song.dir, 's.mp3'));
  });

  await t.test('keeping the audio repairs a song that lost it to that name', async () => {
    const song = await newSong(TXT.replace('s.mp3', 'media'));
    assert.strictEqual(song.cached().audio, null);
    await (
      await changeVideo(song)
    )();
    assertHas(song, '#MP3:s.mp3');
  });

  const urlOf = (name) => `https://www.youtube.com/watch?v=${name.padEnd(11, '_')}`;
  const video = (name) => ({ youtubeUrl: urlOf(name) });
  /** The song's video as a client gets it: its URL and the content behind it. */
  const served = async (song) => {
    const { video: url } = await send('GET', `/api/songs/${song.id}`);
    const res = await app.request(url, { headers: authorization });
    assert.strictEqual(res.status, 200);
    return { url, content: (await res.text()).trim() };
  };

  await t.test('changing the video again shows the new one (#1321)', async () => {
    const song = await newSong();
    await (
      await changeVideo(song, video('first'))
    )();
    const first = await served(song);
    assert.strictEqual(first.content, `video of ${urlOf('first')}`);
    await (
      await changeVideo(song, video('second'))
    )();
    const second = await served(song);
    assert.strictEqual(second.content, `video of ${urlOf('second')}`);
    // browsers keep a media URL for a week
    assert.notStrictEqual(second.url, first.url);
    assert.strictEqual((await served(song)).url, second.url);
    assertHas(song, '#VIDEO:s.mp4', '#MP3:s.mp3');
    assert.ok(!fs.existsSync(path.join(song.dir, '.download')));
  });

  await t.test('replacing the audio again takes the new recording (#1321)', async () => {
    const song = await newSong();
    for (const id of ['first', 'second']) {
      await (
        await changeVideo(song, { ...video(id), skipAudio: false })
      )();
      assert.strictEqual(song.read('s.m4a'), `audio of ${urlOf(id)}`);
      assert.strictEqual(song.read('s.mp4'), `video of ${urlOf(id)}`);
    }
  });

  for (const id of ['broken', 'nothing']) {
    await t.test(`a failed download (${id}) keeps the old video and audio (#1321)`, async () => {
      const song = await newSong(TXT.replace('old.mp4', 's.mp4'), ['s.mp3', 's.mp4']);
      const before = song.lines();
      await (
        await changeVideo(song, { ...video(id), skipAudio: false }, 'error')
      )();
      assert.strictEqual(song.read('s.mp4'), 'x');
      assert.strictEqual(song.read('s.mp3'), 'x');
      assert.deepStrictEqual(song.lines(), before);
      assert.deepStrictEqual(
        fs.readdirSync(song.dir).filter((f) => !f.endsWith('-cover.jpg')),
        ['s.mp3', 's.mp4', 's.txt'],
      );
    });
  }

  await t.test('a video that is the audio of the song is not overwritten (#1321)', async () => {
    const song = await newSong(TXT.replace('s.mp3', 's.mp4').replace('old.mp4', 's.mp4'), [
      's.mp4',
    ]);
    for (const id of ['first', 'second']) {
      await (
        await changeVideo(song, video(id))
      )();
      assertHas(song, '#MP3:s.mp4', '#VIDEO:s-video.mp4');
      assert.strictEqual(song.read('s.mp4'), 'x');
      assert.strictEqual(song.read('s-video.mp4'), `video of ${urlOf(id)}`);
    }
  });

  await t.test('nor is one that another song in the folder has as audio (#1321)', async () => {
    const song = await newSong();
    fs.writeFileSync(path.join(song.dir, 's.mp4'), 'x');
    fs.writeFileSync(path.join(song.dir, 'duet.txt'), TXT.replace('s.mp3', 'S.MP4'));
    await (
      await changeVideo(song)
    )();
    assertHas(song, '#VIDEO:s-video.mp4');
    assert.strictEqual(song.read('s.mp4'), 'x');
  });

  await t.test('headers of a .txt without notes stay too', async () => {
    const song = await newSong(TXT.replace(': 0 4 60 la\n', '#LANGUAGE:German\n'));
    await (
      await changeVideo(song)
    )();
    assertHas(song, '#LANGUAGE:German', '#BPM:300', '#MP3:s.mp3', '#VIDEO:s.mp4');
  });

  await t.test('an uploaded video replaces only its header', async () => {
    const song = await newSong();
    const body = new FormData();
    body.append('video', new File(['clip'], 'clip.webm'));
    const res = await app.request(`/api/songs/${song.id}/video`, {
      method: 'POST',
      headers: authorization,
      body,
    });
    assert.strictEqual(res.status, 200);
    assertHas(song, '#VIDEO:s.webm', '#MP3:s.mp3', '#GAP:0', ': 0 4 60 la');
    assert.ok(!song.lines().includes('#VIDEO:old.mp4'));
  });

  await t.test('auto separation with the audio kept uses the original, once', async () => {
    const { SEPARATOR_JOBS } = require('../dist/plugins/melodiq/services/jobStore.js');
    const queued = (song) =>
      [...SEPARATOR_JOBS.values()].filter((j) => j.type === 'separate' && j.songDir === song.dir);
    const song = await newSong();
    serverConfig.autoVocalSeparation = true;
    await (
      await changeVideo(song)
    )();
    assert.deepStrictEqual(
      queued(song).map((j) => j.audioFile),
      ['s.mp3'],
    );
    await until(() => queued(song)[0].status === 'done', 'auto separation');
    await (
      await changeVideo(song)
    )();
    assert.strictEqual(queued(song).length, 1);
    assertHas(song, '#MP3:s_(Instrumental)_m.mp3', '#ORIGINAL:s.mp3');
  });
});
