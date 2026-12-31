import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGING = fileURLToPath(new URL('../../desktop/packaging', import.meta.url));

/** Stand-ins for the tools of a Mac. They show the script's flow, not that a real image is built. */
const TOOLS = {
  go: 'while [ "$1" != -o ]; do shift; done; echo app >"$2"',
  sips: '',
  iconutil: '',
  codesign: '',
  sleep: 'echo "sleep $1" >>"$CALLS"',
  // fails as often as $FAILURES says; like the real one it keeps quiet about it with -quiet
  hdiutil: `echo hdiutil >>"$CALLS"
for last; do :; done
if [ "$(grep -c hdiutil "$CALLS")" -le "$FAILURES" ]; then
  case " $* " in *" -quiet "*) ;; *) echo "hdiutil: create failed - Resource busy" >&2 ;; esac
  exit 1
fi
echo image >"$last"`,
};

function buildForMac(t, failures) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-package-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const [bin, server, desktop] = ['bin', 'server', 'desktop'].map((name) => path.join(root, name));
  fs.cpSync(PACKAGING, path.join(desktop, 'packaging'), { recursive: true });
  fs.mkdirSync(server);
  fs.mkdirSync(bin);
  for (const [name, body] of Object.entries(TOOLS))
    fs.writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  const calls = path.join(root, 'calls');
  const { status, stderr } = spawnSync(
    'bash',
    [path.join(desktop, 'packaging/build.sh'), 'darwin', 'arm64', server, 'v1.7.0'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        CALLS: calls,
        FAILURES: String(failures),
      },
    },
  );
  return {
    status,
    stderr,
    calls: fs.readFileSync(calls, 'utf8').trim().split('\n'),
    built: fs.existsSync(path.join(desktop, 'build/nexumia-host-macos-arm64.dmg')),
  };
}

test('the macOS package needs one call of hdiutil when it works', (t) => {
  const { status, calls, built } = buildForMac(t, 0);
  assert.deepEqual({ status, calls, built }, { status: 0, calls: ['hdiutil'], built: true });
});

test('a passing failure of hdiutil is shown and does not fail the package (#2513)', (t) => {
  const { status, stderr, calls, built } = buildForMac(t, 1);
  assert.deepEqual({ status, built }, { status: 0, built: true });
  assert.deepEqual(calls, ['hdiutil', 'sleep 5', 'hdiutil']);
  assert.match(stderr, /Resource busy/);
});

test('a lasting failure of hdiutil fails the package and names the command (#2513)', (t) => {
  const { status, stderr, calls, built } = buildForMac(t, 9);
  assert.deepEqual({ status, built }, { status: 1, built: false });
  assert.equal(calls.filter((call) => call === 'hdiutil').length, 3);
  assert.match(stderr, /Resource busy[\s\S]*hdiutil create failed \(attempt 3 of 3\)/);
});
