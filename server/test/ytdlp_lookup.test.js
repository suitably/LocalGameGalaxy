const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('yt-dlp is looked for once and without blocking the server (#1530)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { ensureYtDlp, spawnYtDlp } = require('../dist/plugins/melodiq/services/ytdlp.js');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });

  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'ytdlp-lookup-'));
  const calls = path.join(bin, 'calls');
  const program = path.join(bin, 'yt-dlp');
  const install = () =>
    fs.writeFileSync(
      program,
      [
        '#!/bin/sh',
        `echo "$*" >> "${calls}"`,
        '[ "$1" = "--version" ] && sleep 0.3',
        'exit 0',
      ].join('\n'),
      { mode: 0o755 },
    );
  const probes = () =>
    fs
      .readFileSync(calls, 'utf-8')
      .split('\n')
      .filter((line) => line === '--version').length;
  install();
  const realPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${realPath}`;
  t.after(() => {
    process.env.PATH = realPath;
    fs.rmSync(bin, { recursive: true, force: true });
  });
  const search = (query) =>
    app.request(`/api/youtube/search?${query}`, {
      headers: { Authorization: `Bearer ${serverConfig.token}` },
    });

  await t.test('searches at the same time share one lookup, timers go on meanwhile', async () => {
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    const answers = await Promise.all([search('q=a'), search('q=b')]);
    clearInterval(timer);
    assert.deepStrictEqual(
      answers.map((r) => r.status),
      [200, 200],
    );
    assert.ok(ticks >= 10, `${ticks} ticks`);
    assert.strictEqual((await search('q=c')).status, 200);
    assert.strictEqual(probes(), 1);
  });

  await t.test('the number of results is limited', async () => {
    await search('q=many&limit=100000');
    await search('q=none&limit=-3');
    const args = fs.readFileSync(calls, 'utf-8');
    assert.match(args, /ytsearch25:many/);
    assert.match(args, /ytsearch1:none/);
  });

  await t.test('a yt-dlp that is gone is looked for again', async () => {
    const job = { log: [] };
    fs.rmSync(program);
    await assert.rejects(spawnYtDlp(await ensureYtDlp(job), []), /not found on the server/);
    install();
    assert.strictEqual(await ensureYtDlp(job), 'yt-dlp');
    assert.strictEqual(probes(), 2);
  });
  await t.test('who may not install programs shares the lookup, not an installation', async () => {
    fs.rmSync(program);
    await assert.rejects(spawnYtDlp('yt-dlp', []), /not found on the server/);
    // no pip3, curl or wget here either: the installation fails without touching the network
    process.env.PATH = bin;
    const guest = { log: [] };
    const owner = { log: [], mayInstallTools: true };
    const [refused, failed] = await Promise.allSettled([ensureYtDlp(guest), ensureYtDlp(owner)]);
    process.env.PATH = `${bin}${path.delimiter}${realPath}`;
    assert.strictEqual(refused.reason.name, 'YtDlpMissingError');
    assert.deepStrictEqual(guest.log, []);
    assert.match(failed.reason.message, /installation failed/);
    install();
    assert.strictEqual(await ensureYtDlp(guest), 'yt-dlp');
  });
});
