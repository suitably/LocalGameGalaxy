import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scaffold-game.mjs', import.meta.url));

// A dry run computes every patch against the current tree, so a moved anchor fails here.
test('the scaffolder still finds its anchors', () => {
  const out = execFileSync(
    process.execPath,
    [SCRIPT, '--id=zz-probe', '--title=Probe', '--dry-run'],
    { encoding: 'utf-8' },
  );
  assert.match(out, /src\/games\/zz-probe\/ZzProbeGame\.tsx/);
  assert.match(out, /src\/lib\/storageKeys\.ts/);
  assert.match(out, /src\/lib\/catalog\/entries\.ts/);
});
