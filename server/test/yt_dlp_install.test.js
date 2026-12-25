// #1538: the server runs a downloaded yt-dlp only with the checksum its release names.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('a yt-dlp download is used only with the checksum of its release (#1538)', async (t) => {
  const { ensureYtDlp } = require('../dist/plugins/melodiq/services/ytdlp.js');
  const known = ['/usr/local/bin/yt-dlp', path.join(process.cwd(), 'yt-dlp')];
  if (known.some((p) => fs.existsSync(p))) return t.skip('yt-dlp is installed here');
  const { CONFIG_PATH, PATH, HOME } = process.env;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-ytdlp-'));
  const bin = path.join(tmp, 'bin'); // the only program there is curl
  fs.mkdirSync(bin);
  Object.assign(process.env, { PATH: bin, HOME: tmp });
  const release = path.join(tmp, 'release');
  const state = path.join(tmp, 'state');
  const started = path.join(tmp, 'started');
  const calls = path.join(tmp, 'calls');
  process.env.CONFIG_PATH = path.join(state, 'config.json');
  fs.mkdirSync(release);
  t.after(() => {
    Object.assign(process.env, { CONFIG_PATH, PATH, HOME });
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  // curl … -fL <url> -o <dest>: copies the release file of that name
  const curl = [
    '#!/bin/sh',
    'while [ "$1" != -fL ]; do shift; done',
    `echo "$2" >> "${calls}"`,
    `f="${release}/\${2##*/}"`,
    '[ -f "$f" ] || exit 22',
    'while IFS= read -r l; do printf "%s\\n" "$l"; done < "$f" > "$4"',
    '',
  ];
  fs.writeFileSync(path.join(bin, 'curl'), curl.join('\n'), { mode: 0o755 });
  const put = (name, text) => fs.writeFileSync(path.join(release, name), text);
  const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
  const requested = () => {
    const urls = fs.readFileSync(calls, 'utf-8').trim().split('\n');
    fs.rmSync(calls);
    return urls.map((url) => url.split('/').pop());
  };
  const binary = `#!/bin/sh\necho x >> "${started}"\n`;
  const ytDlp = path.join(state, 'tools', 'yt-dlp');

  // without checksums nothing is downloaded, and nothing twice
  const job = { log: [], mayInstallTools: true };
  await assert.rejects(ensureYtDlp(job), /yt-dlp installation failed/);
  await new Promise((resolve) => setTimeout(resolve, 300)); // a second run would still go on
  assert.deepStrictEqual(requested(), ['SHA2-256SUMS']);

  put('yt-dlp', binary);
  put('yt-dlp_linux', binary);
  put('SHA2-256SUMS', `${sha('other')}  yt-dlp\n`); // one wrong, one missing
  await assert.rejects(ensureYtDlp(job), /yt-dlp installation failed/);
  assert.deepStrictEqual(requested(), ['SHA2-256SUMS', 'yt-dlp', 'yt-dlp_linux']);
  assert.strictEqual(job.log.filter((l) => l.includes('checksum of the release')).length, 2);
  assert.ok(!fs.existsSync(started), 'a file with another checksum never runs');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(ytDlp)), []);

  put('SHA2-256SUMS', `${sha('other')}  yt-dlp.exe\n${sha(binary)}  yt-dlp\n`);
  assert.strictEqual(await ensureYtDlp(job), ytDlp);
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(path.dirname(ytDlp)).mode & 0o777, 0o700);
  }
});
