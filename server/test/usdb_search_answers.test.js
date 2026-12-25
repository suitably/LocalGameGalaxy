const test = require('node:test');
const assert = require('node:assert');

test('GET /api/usdb/search answers in one shape and names its failures (#1749)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { setUsdbSessionCookie } = require('../dist/plugins/melodiq/services/usdb.js');
  const http = require('../dist/utils/http.js');
  const app = await createGalaxyServer({ activePlugins: ['melodiq'] });

  /** What usdb.animux.de answers to the login and to the search. */
  const usdb = { login: null, list: null };
  t.mock.method(http, 'httpsPost', async (url) => {
    const answer = url.includes('link=login') ? usdb.login : usdb.list;
    if (answer instanceof Error) throw answer;
    return { status: 200, cookies: ['PHPSESSID=abc; path=/'], ...answer };
  });
  const search = async (query = '?title=abba') => {
    const res = await app.request(`/api/usdb/search${query}`, {
      headers: { Authorization: `Bearer ${serverConfig.token}` },
    });
    const { error, ...body } = await res.json();
    if (res.status !== 200) assert.match(error, /USDB/);
    return { status: res.status, ...body };
  };
  const loginRequired = { status: 409, code: 'usdb_login_required' };

  await t.test('no filter: an empty result, not another shape', async () => {
    const empty = { status: 200, songs: [], totalResults: 0, totalPages: 0 };
    assert.deepStrictEqual(await search(''), empty);
  });

  await t.test('no login saved', async () => {
    assert.deepStrictEqual(await search(), loginRequired);
    assert.deepStrictEqual(await search('?q=abba'), loginRequired);
  });

  serverConfig.setUsdbCredentials('singer', 'secret');

  await t.test('login refused by USDB', async () => {
    usdb.login = { body: 'wrong password' };
    assert.deepStrictEqual(await search(), loginRequired);
  });

  await t.test('USDB unreachable or broken while logging in is no login problem', async () => {
    usdb.login = new Error('getaddrinfo ENOTFOUND');
    assert.deepStrictEqual(await search(), { status: 502 });
    usdb.login = { status: 503, body: 'maintenance' };
    assert.deepStrictEqual(await search(), { status: 502 });
  });

  await t.test('USDB failing the search', async () => {
    usdb.login = { body: '<a>logout</a>' };
    usdb.list = { status: 500, body: '' };
    assert.deepStrictEqual(await search(), { status: 502 });
  });

  await t.test('an expired session logs in once more', async () => {
    setUsdbSessionCookie('PHPSESSID=old');
    usdb.list = { body: 'You are not logged in' };
    assert.deepStrictEqual(await search(), loginRequired);
    usdb.list = { body: 'There are 0 results on 0 page' };
    assert.strictEqual((await search()).status, 200);
  });
});
