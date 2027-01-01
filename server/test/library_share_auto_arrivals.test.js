const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { freePort, pairHosts } = require('../test-support/paired-hosts.cjs');

// Every way a song enters the library, each followed by a look at the queue of the automatic
// separation. The queue is paused: nothing is sent, what is in it stays to be seen.

const YT_DLP = `#!/bin/sh
[ "$1" = "--version" ] && exit 0
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
echo "audio $out" > "$out"
`;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (check, what, timeoutMs = 20000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await pause(25);
  }
  throw new Error(`Timed out waiting for ${what}`);
};

const writeSong = (library, title, { stems = false, recording = true } = {}) => {
  const folder = path.join(library, `Band - ${title}`);
  fs.mkdirSync(folder, { recursive: true });
  const stemHeaders = stems ? `#VOCALS:v-vocals.mp3\n#INSTRUMENTAL:v-instrumental.mp3\n` : '';
  fs.writeFileSync(
    path.join(folder, `${title}.txt`),
    `#TITLE:${title}\n#ARTIST:Band\n#MP3:${title}.mp3\n${stemHeaders}#BPM:120\n: 0 4 60 La\nE\n`,
  );
  const files = [
    ...(recording ? [`${title}.mp3`] : []),
    ...(stems ? ['v-vocals.mp3', 'v-instrumental.mp3'] : []),
  ];
  for (const file of files) fs.writeFileSync(path.join(folder, file), crypto.randomBytes(2000));
  return folder;
};

test('automatic separation queues a song however it arrives', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-arrivals-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aState', 'aBin', 'bSongs', 'bNotes', 'bConfig'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.bConfig, 'config.json'), '{}');
  fs.writeFileSync(path.join(dirs.aBin, 'yt-dlp'), YT_DLP, { mode: 0o755 });
  const { PATH } = process.env;
  process.env.PATH = `${dirs.aBin}${path.delimiter}${PATH}`;
  for (const title of ['Once', 'Paired', 'Copy', 'Listed']) writeSong(dirs.bSongs, title);
  writeSong(dirs.bSongs, 'Done', { stems: true });

  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
    env: {
      PATH,
      CONFIG_PATH: path.join(dirs.bConfig, 'config.json'),
      TOKEN: 'b-master-token',
      PORT: String(port),
      HOST_LINK_PORT: String(await freePort()),
      MUSIC_DIR: dirs.bSongs,
      NOTES_DIR: dirs.bNotes,
      DRAWPOT_DIR: path.join(dirs.bConfig, 'drawpots'),
      PLUGINS: 'melodiq',
      NO_BROWSER: 'true',
    },
    stdio: 'ignore',
  });

  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { HostStore } = require('../dist/plugins/share/hosts.js');
  const { PullManager } = require('../dist/plugins/share/pullManager.js');
  const { RemoteLibrary } = require('../dist/plugins/share/remote/library.js');
  const { SongDownload } = require('../dist/plugins/share/remote/download.js');
  const { importSong } = require('../dist/plugins/share/process/importSong.js');
  const { ProcessRunner } = require('../dist/plugins/share/process/runner.js');
  const { TaskStore } = require('../dist/plugins/share/process/tasks.js');
  const { AutoSeparation } = require('../dist/plugins/share/auto/service.js');
  const { AutoStore } = require('../dist/plugins/share/auto/store.js');

  const hosts = new HostStore(() => dirs.aState);
  const store = new AutoStore(() => dirs.aState);
  const runner = new ProcessRunner({ hosts, tasks: new TaskStore(() => dirs.aState) });
  const started = [];
  const create = () => {
    const auto = new AutoSeparation({ runner, store });
    started.push(auto);
    return auto;
  };
  let auto = create();
  const manager = new PullManager(hosts);
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq'],
    pullManager: manager,
    processRunner: runner,
    autoSeparation: auto,
  });
  serverConfig.addDirectory(dirs.aSongs);
  t.after(async () => {
    for (const s of started) s.stop();
    runner.stop();
    process.env.PATH = PATH;
    const ended = once(child, 'exit');
    if (child.kill()) await ended;
    serverConfig.removeDirectory(dirs.aSongs);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  await waitFor(
    async () => (await fetch(`${B}/health`).catch(() => null))?.ok === true,
    'server B to start',
  );
  await scanner.initialScan();
  // the server starts the queue once the library is read
  await pause(100);
  await auto.configure({ enabled: true, paused: true });

  const request = (url, method = 'GET', body) => {
    const form = body instanceof FormData;
    return app.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        ...(form ? {} : { 'Content-Type': 'application/json' }),
      },
      body: form ? body : body && JSON.stringify(body),
    });
  };
  const titles = () => auto.view().items.map((i) => i.title);
  const queued = (title) => waitFor(() => titles().includes(title), `${title} queued`);
  const times = (title) => titles().filter((x) => x === title).length;
  const songOf = (title) => scanner.getSongCache().find((s) => s.title === title);
  const rescan = () => scanner.scanSongs();
  /** Long enough for a look at the library that has nothing to add. */
  const settled = () => pause(200);

  const download = async (title, extra) => {
    const youtubeUrl = `https://youtu.be/${title.padEnd(11, '_')}`;
    const job = { artist: 'Band', title, videoMode: 'none', youtubeUrl, ...extra };
    const { jobIds } = await (await request('/api/usdb/download', 'POST', [job])).json();
    await waitFor(async () => {
      const now = await (await request(`/api/usdb/status/${jobIds[0]}`)).json();
      if (now.status === 'error') throw new Error(now.error);
      return now.status === 'done';
    }, `download of ${title}`);
  };

  await t.test('a download', async () => {
    await download('Fetched');
    await queued('Fetched');
  });

  await t.test('a new song of a download that opted out is left out for good', async () => {
    await download('Notes', { autoSeparate: false });
    assert.ok(songOf('Notes'), 'the download is in the library');
    await rescan();
    await auto.configure({ enabled: false });
    await auto.configure({ enabled: true, paused: true });
    await settled();
    assert.ok(!titles().includes('Notes'));
  });

  await t.test('an upload of the recording a song lacked', async () => {
    const folder = writeSong(dirs.aSongs, 'Upload', { recording: false });
    await scanner.refreshSongFolder(folder);
    await settled();
    assert.ok(!titles().includes('Upload'), 'nothing to separate yet');
    const body = new FormData();
    body.append('file', new File([crypto.randomBytes(2000)], 'Upload.mp3'));
    const res = await request(`/api/songs/${songOf('Upload').id}/files`, 'POST', body);
    assert.strictEqual(res.status, 200);
    await queued('Upload');
  });

  await t.test('a song another device uploaded', async () => {
    const staging = writeSong(path.join(tmp, 'staging'), 'Sent');
    const body = { txtFile: 'Sent.txt', recording: 'Sent.mp3', folder: 'Band - Sent' };
    await importSong(dirs.aSongs, staging, { ...body, title: 'Sent', artist: 'Band' });
    await queued('Sent');
  });

  await t.test('a song folder copied in by hand, found by a rescan', async () => {
    writeSong(dirs.aSongs, 'Hand');
    writeSong(dirs.aSongs, 'Ready', { stems: true });
    await settled();
    assert.ok(!titles().includes('Hand'));
    await rescan();
    await queued('Hand');
    await settled();
    assert.ok(!titles().includes('Ready'), 'a song with stems');
  });

  await t.test('a song whose stems were deleted', async () => {
    const folder = path.join(dirs.aSongs, 'Band - Ready');
    for (const f of ['v-vocals.mp3', 'v-instrumental.mp3']) fs.rmSync(path.join(folder, f));
    await rescan();
    await queued('Ready');
  });

  await t.test(
    'stems deleted with a replaced recording, by a download that opted out',
    async () => {
      const folder = writeSong(dirs.aSongs, 'Replaced', { stems: true });
      await scanner.refreshSongFolder(folder);
      await settled();
      assert.ok(!titles().includes('Replaced'));
      await download('Replaced', { songId: songOf('Replaced').id, autoSeparate: false });
      await queued('Replaced');
    },
  );

  const share = async () => {
    const res = await fetch(`${B}/api/share/open`, {
      method: 'POST',
      headers: { Authorization: 'Bearer b-master-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: false }),
    });
    return (await res.json()).code;
  };
  const pull = async (...wanted) => {
    const items = (await manager.list()).filter((i) => wanted.includes(i.title));
    await manager.start(items.map(({ kind, id }) => ({ kind, id })));
    await waitFor(() => !manager.status().running, `pull of ${wanted}`);
  };

  await t.test('a pull from a one-time share', async () => {
    await manager.connect(`127.0.0.1:${port}`, await share());
    await pull('Once', 'Done');
    manager.disconnect();
    await queued('Once');
    await settled();
    assert.ok(songOf('Done'), 'the song with stems arrived');
    assert.ok(!titles().includes('Done'));
  });

  const owner = async (route, method = 'GET', body) => {
    const res = await fetch(`${B}${route}`, {
      method,
      headers: { Authorization: 'Bearer b-master-token', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return res.json();
  };

  await t.test('a pull from a paired share', async () => {
    await pairHosts({ manager, stateDir: dirs.aState, owner, port });
    await manager.connectRemembered(hosts.list()[0].id);
    await pull('Paired');
    await queued('Paired');
  });

  await t.test('"Download to this device"; a song only listed is not queued', async () => {
    const library = new RemoteLibrary(hosts);
    await library.refresh();
    const remote = library.songs(scanner.getSongCache()).map((s) => s.song.title);
    assert.ok(remote.includes('Copy') && remote.includes('Listed'), remote.join());
    await rescan();
    await settled();
    assert.ok(!titles().includes('Copy') && !titles().includes('Listed'));
    const id = library.songs(scanner.getSongCache()).find((s) => s.song.title === 'Copy').song.id;
    const copy = new SongDownload(library);
    await copy.start(id);
    await waitFor(() => copy.state().status !== 'running' && songOf('Copy'), 'the copy');
    await queued('Copy');
    assert.ok(!titles().includes('Listed'));
  });

  await t.test('two triggers for one song give one entry', async () => {
    const folder = writeSong(dirs.aSongs, 'Twice');
    await Promise.all([
      scanner.refreshSongFolder(folder),
      scanner.addOrUpdateSongInCache(path.join(folder, 'Twice.txt')),
      rescan(),
    ]);
    auto.downloaded(songOf('Twice').id, true);
    await queued('Twice');
    await settled();
    assert.strictEqual(times('Twice'), 1);
    assert.strictEqual(new Set(titles()).size, titles().length);
  });

  await t.test('a removed song stays out until it is asked for', async () => {
    const { id } = songOf('Hand');
    auto.remove(id);
    await rescan();
    await auto.configure({ enabled: false });
    assert.strictEqual(
      await auto.backlogCount(),
      scanner.getSongCache().filter((s) => !['Hand', 'Notes', 'Done'].includes(s.title)).length,
    );
    await auto.configure({ enabled: true, paused: true });
    await settled();
    assert.ok(!titles().includes('Hand'));
    auto.asked(id);
    await queued('Hand');
  });

  await t.test('songs that arrived while the server was off are queued at the start', async () => {
    auto.stop();
    await scanner.refreshSongFolder(writeSong(dirs.aSongs, 'Meanwhile'));
    await settled();
    assert.ok(!titles().includes('Meanwhile'));
    auto = create();
    auto.start();
    await queued('Meanwhile');
  });
});
