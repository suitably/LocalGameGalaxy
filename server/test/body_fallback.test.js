const test = require('node:test');
const assert = require('node:assert');
const { Hono } = require('hono');

const { readJsonObject, readJsonObjectList } = require('../dist/utils/body.js');

const app = new Hono();
app.post('/echo', async (c) => c.json(await readJsonObject(c)));
app.post('/list', async (c) => c.json(await readJsonObjectList(c)));
const post = (body, url = '/echo') =>
  app.request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

test('a missing body falls back to an empty object', async () => {
  const res = await app.request('/echo', { method: 'POST' });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), {});
});

test('a malformed body falls back to an empty object', async () => {
  assert.deepStrictEqual(await (await post('{nope')).json(), {});
});

test('non-object JSON (array, string, null) falls back to an empty object', async () => {
  for (const raw of ['[1]', '"x"', '5', 'null']) {
    assert.deepStrictEqual(await (await post(raw)).json(), {}, raw);
  }
});

test('an object body is returned unchanged', async () => {
  assert.deepStrictEqual(await (await post('{"path":"/a"}')).json(), { path: '/a' });
});

test('a list body keeps its objects; one object counts as a list of one', async () => {
  const list = async (raw) => (await post(raw, '/list')).json();
  assert.deepStrictEqual(await list('[{"a":1},null,5,"x",[],{"b":2}]'), [{ a: 1 }, { b: 2 }]);
  assert.deepStrictEqual(await list('{"a":1}'), [{ a: 1 }]);
  for (const raw of ['null', '5', '"x"', '[]', '{nope', undefined]) {
    assert.deepStrictEqual(await list(raw), [], String(raw));
  }
});
