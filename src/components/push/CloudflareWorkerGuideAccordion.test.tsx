/** The commands for an own push worker are explained in the app's language (#2441) and readable (#2492). */
// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { realTexts } from '../../lib/testing/deleteQuestion';
import { contrastOf, renderInMode } from '../../lib/testing/lightContrast';
import { mountForTests } from '../../lib/testing/mountForTests';
import { CloudflareWorkerGuideAccordion } from './CloudflareWorkerGuideAccordion';

const show = mountForTests();

const COMMANDS = [
  'cd server/cloudflare-push-relay',
  'npx web-push generate-vapid-keys',
  'npx wrangler secret put VAPID_PUBLIC_KEY --config wrangler.toml',
  'npx wrangler secret put VAPID_PRIVATE_KEY --config wrangler.toml',
  'npx wrangler kv namespace create PUSH_KV --config wrangler.toml',
  'npx wrangler deploy --config wrangler.toml',
];

it.each([
  [
    'en',
    [
      '# 1. Go to the worker folder',
      '# 2. Generate the VAPID keys',
      '# 3. Store the secrets at Cloudflare',
      '# 4. Optional: create a KV namespace for permanent storage',
      '# 5. Deploy',
    ],
  ],
  [
    'de',
    [
      '# 1. In den Worker-Ordner wechseln',
      '# 2. VAPID-Schlüssel generieren',
      '# 3. Secrets bei Cloudflare hinterlegen',
      '# 4. Optional: KV Namespace für persistente Speicherung erstellen',
      '# 5. Deployen',
    ],
  ],
] as const)('worker commands (%s)', async (lng, comments) => {
  await realTexts(lng);
  await show(<CloudflareWorkerGuideAccordion />);
  const lines = document.querySelector('pre')!.textContent!.split('\n').filter(Boolean);
  expect(lines.filter((line) => line.startsWith('#'))).toEqual(comments);
  expect(lines.filter((line) => !line.startsWith('#'))).toEqual(COMMANDS);
});

it.each(['light', 'dark'] as const)('worker commands are readable in %s mode', (mode) => {
  const cleanUp = renderInMode(mode, <CloudflareWorkerGuideAccordion />);
  const contrast = contrastOf(document.querySelector('pre')!);
  cleanUp();
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});
