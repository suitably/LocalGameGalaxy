const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Stand-in for yt-dlp: every file holds the id of the video; no thumbnail for `nocover`, a failure
// that leaves half a thumbnail for `badcover`, nothing but a thumbnail for `broken`
const YT_DLP = `#!/bin/sh
[ "$1" = "--version" ] && exit 0
out=""; prev=""; url=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; url="$a"; done
id="\${url##*v=}"; id="\${id%%_*}" # the filler of the 11 characters is no part of the name
case "$*" in *--write-thumbnail*) [ "$id" = nocover ] || echo "$id" > "$out.jpg"; [ "$id" != badcover ]; exit ;; esac
[ "$id" = broken ] && exit 1
echo "$id" > "$out"
`;

const txt = (title, ...headers) =>
  [
    `#TITLE:${title}`,
    '#ARTIST:Band',
    '#MP3:s.mp3',
    ...headers,
    '#BPM:300',
    ': 0 4 60 la',
    'E',
  ].join('\n');

test('Changing the video of a song leaves a song that shares it alone (#1351)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    addOrUpdateSongInCache,
    parseSongFile,
  } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-shared-video-'));
  const [bin, library] = ['bin', 'library'].map((d) => path.join(tmp, d));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  fs.writeFileSync(path.join(bin, 'yt-dlp'), YT_DLP, { mode: 0o755 });
  const { PATH } = process.env;
  process.env.PATH = `${bin}${path.delimiter}${PATH}`;
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  t.after(() => {
    process.env.PATH = PATH;
    serverConfig.removeDirectory(library);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const headers = { Authorization: `Bearer ${serverConfig.token}` };

  /** "Change video" to the YouTube video `id`; resolves when the job has the status `expected`. */
  const changeVideo = async (songId, id, expected = 'done') => {
    const youtubeUrl = `https://youtu.be/${id.padEnd(11, '_')}`;
    const job = { songId, videoMode: 'mp4', skipAudio: true, youtubeUrl };
    const res = await app.request('/api/usdb/download', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify([job]),
    });
    const { jobIds } = await res.json();
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const now = await (await app.request(`/api/usdb/status/${jobIds[0]}`, { headers })).json();
      if (now.status === expected) return;
      if (now.status === 'error') throw new Error(now.error);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${id}`);
  };
  const upload = async (songId, name, content) => {
    const body = new FormData();
    body.append('video', new File([content], name));
    const res = await app.request(`/api/songs/${songId}/video`, { method: 'POST', headers, body });
    assert.strictEqual(res.status, 200);
  };

  let count = 0;
  /** A folder with the songs `s.txt` and `s [DUET].txt` and these files (their content: `old`). */
  const newFolder = async (solo, duet, files) => {
    const dir = path.join(library, `Folder ${++count}`);
    fs.mkdirSync(dir);
    for (const f of ['s.mp3', ...files]) fs.writeFileSync(path.join(dir, f), 'old');
    fs.writeFileSync(path.join(dir, 's.txt'), txt('S', ...solo));
    fs.writeFileSync(path.join(dir, 's [DUET].txt'), txt('S [DUET]', ...duet));
    const [{ id }] = await Promise.all(
      ['s.txt', 's [DUET].txt'].map((f) => addOrUpdateSongInCache(path.join(dir, f))),
    );
    return {
      id,
      files: () => fs.readdirSync(dir).filter((f) => /\.(mp4|webm|jpg)$/.test(f)),
      /** Name and content of the media files a song shows. */
      shows: async (f) => {
        const song = await parseSongFile(path.join(dir, f), library);
        const file = (p) => p && `${path.basename(p)}: ${fs.readFileSync(p, 'utf-8').trim()}`;
        return [song.video, song.cover, song.background].map(file);
      },
    };
  };
  const SHARED = ['#VIDEO:s.mp4', '#COVER:s-cover.jpg'];
  const FILES = ['s.mp4', 's-cover.jpg'];

  await t.test('the duet keeps video and cover, the song gets files of its own', async () => {
    const song = await newFolder(SHARED, SHARED, FILES);
    await changeVideo(song.id, 'first');
    assert.deepStrictEqual(await song.shows('s [DUET].txt'), [
      's.mp4: old',
      's-cover.jpg: old',
      null,
    ]);
    const own = (id) => [`s (2).mp4: ${id}`, `s-cover (2).jpg: ${id}`, null];
    assert.deepStrictEqual(await song.shows('s.txt'), own('first'));
    // the next change replaces the files of the first one
    await changeVideo(song.id, 'second');
    assert.deepStrictEqual(await song.shows('s.txt'), own('second'));
    assert.deepStrictEqual(song.files(), ['s (2).mp4', 's-cover (2).jpg', 's-cover.jpg', 's.mp4']);
  });

  await t.test('a file is also shared as background and in another case', async () => {
    const song = await newFolder(SHARED, ['#VIDEO:S.MP4', '#BACKGROUND:s-cover.jpg'], FILES);
    await changeVideo(song.id, 'new');
    assert.deepStrictEqual(await song.shows('s.txt'), [
      's (2).mp4: new',
      's-cover (2).jpg: new',
      null,
    ]);
    assert.strictEqual((await song.shows('s [DUET].txt'))[2], 's-cover.jpg: old');
  });

  await t.test('a name that another file has is not free', async () => {
    const song = await newFolder(SHARED, SHARED, [...FILES, 's (2).mp4', 's-cover (2).jpg']);
    await changeVideo(song.id, 'new');
    assert.deepStrictEqual(await song.shows('s.txt'), [
      's (3).mp4: new',
      's-cover (3).jpg: new',
      null,
    ]);
  });

  await t.test('a free name that the duet took over later is not overwritten', async () => {
    const own = ['#VIDEO:s (2).mp4', '#COVER:s-cover (2).jpg'];
    const song = await newFolder(own, own, ['s (2).mp4', 's-cover (2).jpg']);
    await changeVideo(song.id, 'new');
    assert.deepStrictEqual(await song.shows('s.txt'), ['s.mp4: new', 's-cover.jpg: new', null]);
    assert.deepStrictEqual(await song.shows('s [DUET].txt'), [
      's (2).mp4: old',
      's-cover (2).jpg: old',
      null,
    ]);
  });

  await t.test('the audio of the song is not taken for its earlier video', async () => {
    const own = ['#VIDEO:s-video.mp4', '#COVER:s-cover.jpg', '#MP3:s.mp4'];
    const song = await newFolder(own, own, ['s.mp4', 's-video.mp4', 's-cover.jpg']);
    await changeVideo(song.id, 'new');
    assert.strictEqual((await song.shows('s.txt'))[0], 's-video (2).mp4: new');
    assert.strictEqual((await song.shows('s [DUET].txt'))[0], 's-video.mp4: old');

    const numbered = await newFolder(['#VIDEO:s (2).mp4', '#MP3:s (2).mp4'], [], ['s (2).mp4']);
    await changeVideo(numbered.id, 'new');
    assert.deepStrictEqual(numbered.files(), ['s (2).mp4', 's-cover.jpg', 's.mp4']);
    assert.strictEqual((await numbered.shows('s.txt'))[0], 's.mp4: new');
  });

  await t.test('without a new thumbnail the song keeps its own cover', async () => {
    const song = await newFolder(SHARED, SHARED, FILES);
    await changeVideo(song.id, 'first');
    await changeVideo(song.id, 'nocover');
    assert.deepStrictEqual(await song.shows('s.txt'), [
      's (2).mp4: nocover',
      's-cover (2).jpg: first',
      null,
    ]);
  });

  await t.test('a thumbnail that a failed yt-dlp left does not replace the cover', async () => {
    const song = await newFolder(['#VIDEO:s.mp4', '#COVER:s-cover.jpg'], [], FILES);
    await changeVideo(song.id, 'badcover');
    assert.deepStrictEqual(await song.shows('s.txt'), [
      's.mp4: badcover',
      's-cover.jpg: old',
      null,
    ]);
  });

  await t.test('a failed download changes no cover and leaves no file', async () => {
    const song = await newFolder(SHARED, SHARED, FILES);
    await changeVideo(song.id, 'broken', 'error');
    for (const f of ['s.txt', 's [DUET].txt']) {
      assert.deepStrictEqual(await song.shows(f), ['s.mp4: old', 's-cover.jpg: old', null]);
    }
    assert.deepStrictEqual(song.files(), ['s-cover.jpg', 's.mp4']);
  });

  await t.test('an uploaded video does not replace that of the duet either', async () => {
    const song = await newFolder(['#VIDEO:s.webm'], ['#VIDEO:s.webm'], ['s.webm']);
    for (const content of ['first', 'second']) {
      await upload(song.id, 'clip.webm', content);
      assert.deepStrictEqual(await song.shows('s.txt'), [`s (2).webm: ${content}`, null, null]);
    }
    assert.deepStrictEqual(await song.shows('s [DUET].txt'), ['s.webm: old', null, null]);
    assert.deepStrictEqual(song.files(), ['s (2).webm', 's.webm']);
  });

  await t.test('two songs with their own files: the usual names', async () => {
    const song = await newFolder(
      SHARED,
      ['#VIDEO:d.mp4', '#COVER:d.jpg'],
      [...FILES, 'd.mp4', 'd.jpg'],
    );
    await changeVideo(song.id, 'new');
    assert.deepStrictEqual(await song.shows('s.txt'), ['s.mp4: new', 's-cover.jpg: new', null]);
    assert.deepStrictEqual(song.files(), ['d.jpg', 'd.mp4', 's-cover.jpg', 's.mp4']);
  });
});
