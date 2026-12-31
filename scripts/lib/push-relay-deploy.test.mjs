/**
 * Inside `server/cloudflare-push-relay` wrangler prefers the `wrangler.jsonc` of the repository root
 * (the app's worker) to the folder's own `wrangler.toml`, so every command there names it (#2147).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const RELAY = 'server/cloudflare-push-relay';

test('the relay workflow checks and deploys with one command that names the relay config', () => {
  const workflow = read('.github/workflows/deploy-push-relay.yml');
  assert.match(workflow, /^ {2}DEPLOY_COMMAND: deploy --config wrangler\.toml$/m);
  assert.match(workflow, /^ {10}command: \$\{\{ env\.DEPLOY_COMMAND \}\}$/m);
  assert.match(
    workflow,
    /read -ra deploy <<< "\$DEPLOY_COMMAND"\n +npx --yes "wrangler@\$WRANGLER_VERSION" "\$\{deploy\[@\]\}" --dry-run/,
  );
  assert.match(read(`${RELAY}/wrangler.toml`), /^name = "galaxy-push-relay"$/m);
});

test('every wrangler command people copy for the relay names its config', () => {
  for (const file of [
    `${RELAY}/README.md`,
    `${RELAY}/wrangler.toml`,
    'src/components/push/CloudflareWorkerGuideAccordion.tsx',
  ]) {
    const commands = read(file).match(/npx wrangler [^`\n]+/g) ?? [];
    assert.ok(commands.length > 0, `no wrangler command in ${file}`);
    for (const command of commands)
      assert.match(command, / --config wrangler\.toml$/, `${file}: ${command}`);
  }
});
