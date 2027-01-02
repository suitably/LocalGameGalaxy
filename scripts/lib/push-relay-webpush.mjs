/**
 * The push relay's folder has to work on its own (people clone only it), so its `webpush.ts`
 * starts with a written copy of the app worker's Web Push file instead of an import (#2601).
 */
export const SOURCE = 'cloudflare/webPush.ts';
export const COPY = 'server/cloudflare-push-relay/webpush.ts';

const END = '\n// ─── END OF GENERATED CODE ───';
const BANNER = `// GENERATED from ${SOURCE} of suitably/LocalGameGalaxy by \`npm run sync:push-relay\`.
// Do not edit anything above the line "END OF GENERATED CODE".
`;

/** Git on Windows may check files out with CRLF; that is no difference. */
const lf = (text) => text.replace(/\r\n/g, '\n');

export const isCurrent = (source, copy) => lf(copy) === relayCopy(source, copy);

/** The relay's `webpush.ts` for a given source: a new generated part, `current`'s own part kept. */
export function relayCopy(sourceText, currentText) {
  const source = lf(sourceText);
  const current = lf(currentText);
  const foreign = source.match(
    /^(?:import|export)\b[^;]*?\bfrom\s+['"][^'"]+['"]|^import\s+['"].*/m,
  );
  if (foreign) throw new Error(`${SOURCE} must not import anything: ${foreign[0]}`);
  const end = current.indexOf(END);
  if (end < 0) throw new Error(`${COPY} has lost its line "END OF GENERATED CODE"`);
  return BANNER + source + current.slice(end);
}
