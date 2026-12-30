/**
 * USDB asked by the app itself [ID: LIB-DEVICE-SONGS-USDB]
 *
 * Its pages are read with the companion server's own parser: a copy would drift whenever USDB
 * changes them. The login stays in the native part (`songStorePlugin.ts`).
 */
import {
  mergeUsdbResults,
  parseUsdbLyrics,
  parseUsdbSearch,
  songQueryFilters,
  USDB_LYRICS_FORM,
  usdbSearchForm,
  type UsdbSearchResult,
} from '../../../server/src/plugins/melodiq/services/usdbHtml';
import { CompanionRequestError } from '../companion/companionRequest';
import { SongStore, USDB_LOGIN_REQUIRED, type UsdbPage } from './songStorePlugin';

/** The error the app shows, with the status and code a companion server would answer. */
function toRequestError(error: unknown): CompanionRequestError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const text = typeof message === 'string' && message ? message : 'USDB is not reachable';
  return code === USDB_LOGIN_REQUIRED
    ? new CompanionRequestError(409, text, undefined, 'usdb_login_required')
    : new CompanionRequestError(502, text);
}

async function ask(page: UsdbPage, form: string, freshLogin = false): Promise<string> {
  const answer = await SongStore.usdbRequest({ ...page, form, freshLogin }).catch((e: unknown) => {
    throw toRequestError(e);
  });
  if (answer.status !== 200) throw new CompanionRequestError(502, `USDB HTTP ${answer.status}`);
  return answer.body;
}

export async function searchUsdb(query: string): Promise<UsdbSearchResult> {
  // one after the other: the first request may have to sign in
  const results: UsdbSearchResult[] = [];
  for (const filters of songQueryFilters(query)) {
    results.push(parseUsdbSearch(await ask({ page: 'list' }, usdbSearchForm(filters))));
  }
  return mergeUsdbResults(results);
}

/** The song's `.txt`. A page without one can mean an expired login: asked once more with a new one. */
export async function fetchUsdbLyrics(songId: string): Promise<string> {
  const page: UsdbPage = { page: 'gettxt', songId };
  try {
    return parseUsdbLyrics(await ask(page, USDB_LYRICS_FORM));
  } catch (e) {
    if (e instanceof CompanionRequestError) throw e;
    return parseUsdbLyrics(await ask(page, USDB_LYRICS_FORM, true));
  }
}

export const usdbUsername = async (): Promise<string | null> =>
  (await SongStore.usdbAccount()).username;

/** Rejects with the code `usdb_login_required` when USDB refuses the login. */
export const signInToUsdb = (username: string, password: string): Promise<void> =>
  SongStore.usdbLogin({ username, password }).catch((e: unknown) => {
    throw toRequestError(e);
  });

export const signOutOfUsdb = (): Promise<void> => SongStore.usdbLogout();
