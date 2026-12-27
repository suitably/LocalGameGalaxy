/** Pure parts of `scripts/cleanup-cloudflare-previews.mjs`. */

/** The `name` in the text of a `wrangler.jsonc` (JSON with comments). */
export function workerNameOf(jsonc) {
  const json = jsonc.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (part) =>
    part.startsWith('"') ? part : '',
  );
  return JSON.parse(json).name;
}

/**
 * Arguments of `npx` that delete the preview of `branch`, one array entry each: branch names may
 * hold `$(…)`, backticks and quotes, so they must never reach a shell (#1546). null for a name
 * that wrangler could take for an option or that needs more than plain characters.
 */
export function wranglerDeleteArgs({ branch, workerName, wranglerVersion }) {
  if (!/^[\w./][\w./-]*$/.test(branch)) return null;
  return [
    '--yes',
    `wrangler@${wranglerVersion}`,
    'preview',
    'delete',
    '--name',
    branch,
    '-y',
    '--worker-name',
    workerName,
  ];
}
