import { serverConfig } from '../../../config';
import { httpsPost } from '../../../utils/http';
import {
  parseUsdbLyrics,
  parseUsdbSearch,
  USDB_LYRICS_FORM,
  usdbSearchForm,
  type UsdbSearchFilters,
  type UsdbSearchResult,
} from './usdbHtml';

let USDB_SESSION_COOKIE: string | null = null;

export const getUsdbSessionCookie = (): string | null => USDB_SESSION_COOKIE;
export const setUsdbSessionCookie = (val: string | null): void => {
  USDB_SESSION_COOKIE = val;
};

/** Expected state, not a fault: no login saved, or USDB does not accept the saved one. */
export class UsdbLoginRequired extends Error {}

/** USDB does not answer, or with an error of its own. */
export class UsdbUnavailable extends Error {}

const askUsdb = async (url: string, body: string, headers?: Record<string, string>) => {
  try {
    return await httpsPost(url, body, headers);
  } catch (e: unknown) {
    throw new UsdbUnavailable(`USDB is not reachable: ${e instanceof Error ? e.message : e}`);
  }
};

export async function usdbLogin(
  username?: string | null,
  password?: string | null,
): Promise<string> {
  if (!username || !password) {
    throw new UsdbLoginRequired('USDB credentials not set. Please provide username and password.');
  }
  const body = new URLSearchParams({ user: username, pass: password, login: 'Login' }).toString();
  const res = await askUsdb('https://usdb.animux.de/index.php?link=login', body);
  if (res.status && res.status >= 500) throw new UsdbUnavailable(`USDB HTTP ${res.status}`);
  if (!res.body.includes('logout')) {
    throw new UsdbLoginRequired('USDB login failed – check username/password.');
  }
  const cookie = (res.cookies || []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie || !cookie.includes('PHPSESSID')) {
    throw new Error('USDB login failed – session cookie not set.');
  }
  return cookie;
}

export async function getUsdbCookie(forceRefresh = false): Promise<string> {
  if (!serverConfig.usdbUsername || !serverConfig.usdbPassword) {
    throw new UsdbLoginRequired('USDB credentials not set. Please save your credentials above.');
  }
  if (!USDB_SESSION_COOKIE || forceRefresh) {
    USDB_SESSION_COOKIE = await usdbLogin(serverConfig.usdbUsername, serverConfig.usdbPassword);
  }
  return USDB_SESSION_COOKIE;
}

export async function searchUsdb(filters: UsdbSearchFilters): Promise<UsdbSearchResult> {
  let cookie = await getUsdbCookie();

  const params = usdbSearchForm(filters);
  const list = () => askUsdb('https://usdb.animux.de/?link=list', params, { Cookie: cookie });
  let res = await list();

  if (res.status === 200 && res.body.includes('You are not logged in')) {
    cookie = await getUsdbCookie(true);
    res = await list();
  }

  if (res.status !== 200) throw new UsdbUnavailable(`USDB search HTTP ${res.status}`);
  if (res.body.includes('You are not logged in')) {
    throw new UsdbLoginRequired(
      'USDB requires login to search. Please save your credentials above.',
    );
  }
  return parseUsdbSearch(res.body);
}

export async function fetchUsdbTxt(usdbId: string, cookie?: string): Promise<string> {
  const url = `https://usdb.animux.de/?link=gettxt&id=${usdbId}`;
  const res = await askUsdb(url, USDB_LYRICS_FORM, cookie ? { Cookie: cookie } : undefined);
  if (res.status !== 200) throw new UsdbUnavailable(`USDB txt fetch HTTP ${res.status}`);

  return parseUsdbLyrics(res.body);
}
