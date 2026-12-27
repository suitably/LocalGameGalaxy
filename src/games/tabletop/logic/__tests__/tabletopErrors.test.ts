/** #1554: errors reach the screen in the app's language. */
import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import de from '../../../../../public/locales/de/translation.json';
import en from '../../../../../public/locales/en/translation.json';
import { parsePcioFile } from '../pcioParser';
import { TabletopError, tabletopErrorText } from '../tabletopErrors';

const t = ((key: string, { detail }: { detail: string }) => `${key}|${detail}`) as TFunction;
const failure = (source: ArrayBuffer | string) =>
  parsePcioFile(source).then(
    () => null,
    (e: unknown) => e,
  );

describe('tabletopErrorText', () => {
  it('asks for the text of a code and passes other messages on', () => {
    expect(tabletopErrorText(new TabletopError('image_http', '404'), t)).toBe(
      'games.tabletop.errors.image_http|404',
    );
    expect(tabletopErrorText(new Error('HTTP 500'), t)).toBe('HTTP 500');
    expect(tabletopErrorText('odd', t)).toBe('odd');
  });

  it('has the same codes in both languages', () => {
    expect(Object.keys(de.games.tabletop.errors)).toEqual(Object.keys(en.games.tabletop.errors));
  });
});

describe('a file that cannot be imported', () => {
  it('says which part is broken', async () => {
    expect(await failure('{ broken')).toMatchObject({ code: 'invalid_game_file' });
    expect(await failure(new ArrayBuffer(8))).toMatchObject({ code: 'archive_broken' });
  });

  it('says that an archive holds no game', async () => {
    const { zipSync, strToU8 } = await import('fflate');
    const zip = zipSync({ 'readme.txt': strToU8('hello') });
    expect(await failure(zip.buffer as ArrayBuffer)).toMatchObject({ code: 'archive_no_game' });
  });
});
