/** Loads the real TypeScript importer (ttsParser + steamWorkshopApi) through Vite's module runner. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function loadParser() {
  const load = async (name) => {
    const file = path.join(ROOT, 'src/games/tabletop/logic', name);
    const { module } = await runnerImport(file, { root: ROOT, configFile: false });
    return module;
  };
  const { parseTtsSaveFile, isTtsSaveFile, sanitizeTtsUrl } = await load('ttsParser.ts');
  const { classifyTtsObject } = await load('ttsImportReport.ts');
  const { decodeModBuffer } = await load('steamWorkshopApi.ts');
  return { parseTtsSaveFile, isTtsSaveFile, sanitizeTtsUrl, classifyTtsObject, decodeModBuffer };
}
