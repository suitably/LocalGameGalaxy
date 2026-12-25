const test = require('node:test');
const assert = require('node:assert');

const GITHUB_TOKEN = 'ghp-not-a-real-token';

test('POST /api/feedback files an issue with the server token (#1609, #1753)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const app = await createGalaxyServer({ activePlugins: ['relay'] });

  t.mock.method(console, 'error', () => {});
  let github = () => Response.json({ html_url: 'https://github.com/o/r/issues/7', number: 7 });
  const fetchStub = t.mock.method(globalThis, 'fetch', async (url, init) => github(url, init));

  const report = { title: 'Dice stuck', body: 'They never stop', type: 'bug' };
  const send = async (body, headers = { Authorization: `Bearer ${serverConfig.token}` }) => {
    fetchStub.mock.resetCalls();
    const res = await app.request('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    assert.ok(!text.includes(GITHUB_TOKEN), 'the GitHub token never leaves the server');
    const calls = fetchStub.mock.calls.map(({ arguments: [url, init] }) => ({
      url,
      authorization: init.headers.Authorization,
      ...JSON.parse(init.body),
    }));
    return { status: res.status, body: JSON.parse(text), calls };
  };

  await t.test('needs a token of this server', async () => {
    const { status, calls } = await send(report, {});
    assert.deepStrictEqual([status, calls], [401, []]);
  });

  await t.test('without a GitHub token: not configured, no fault of the request', async () => {
    const { status, body, calls } = await send(report);
    assert.deepStrictEqual([status, body.code, calls], [503, 'feedback_not_configured', []]);
    assert.match(body.error, /not configured/);
  });

  serverConfig.githubToken = GITHUB_TOKEN;
  serverConfig.githubOwner = 'owner';
  serverConfig.githubRepo = 'repo';

  await t.test('title and body must be text within the limits of GitHub', async () => {
    for (const bad of [
      { title: '' },
      { title: undefined },
      { title: { a: 1 } },
      { title: 'x'.repeat(256) },
      { body: '' },
      { body: ['x'] },
      { body: 'x'.repeat(65_537) },
    ]) {
      const { status, calls } = await send({ ...report, ...bad });
      assert.deepStrictEqual([status, calls], [400, []], Object.keys(bad)[0]);
    }
    const longest = { ...report, title: 'x'.repeat(250), body: 'x'.repeat(65_536) };
    assert.strictEqual((await send(longest)).status, 200);
  });

  await t.test('kind decides label and prefix; only api.github.com gets the token', async () => {
    for (const [type, prefix, ...labels] of [
      ['bug', '[Bug]', 'bug'],
      ['feature', '[Feature Request]', 'enhancement'],
      ['suggestion', '[Suggestion]', 'question'],
      ['constructor', '[Feedback]'],
      [undefined, '[Feedback]'],
    ]) {
      const { status, body, calls } = await send({ ...report, type });
      assert.strictEqual(status, 200);
      const issueUrl = 'https://github.com/o/r/issues/7';
      assert.deepStrictEqual(body, { success: true, issueUrl, number: 7 });
      assert.deepStrictEqual(calls, [
        {
          url: 'https://api.github.com/repos/owner/repo/issues',
          authorization: `token ${GITHUB_TOKEN}`,
          title: `${prefix} Dice stuck`,
          body: 'They never stop',
          labels: ['user-feedback', ...labels],
        },
      ]);
    }
  });

  await t.test('a refusal of GitHub is a 502, never its own status', async () => {
    for (const upstreamStatus of [401, 403, 404, 422]) {
      github = () => Response.json({ message: 'Bad credentials' }, { status: upstreamStatus });
      const { status, body } = await send(report);
      const error = 'GitHub refused the report: Bad credentials';
      assert.deepStrictEqual([status, body], [502, { error, upstreamStatus }]);
    }
    github = () => new Response('<html>', { status: 503 });
    assert.strictEqual((await send(report)).body.error, 'GitHub refused the report: HTTP 503');
  });

  await t.test('GitHub cannot be reached', async () => {
    github = () => Promise.reject(new Error('fetch failed'));
    const { status, body } = await send(report);
    assert.deepStrictEqual(
      [status, body],
      [502, { error: 'GitHub is not reachable: fetch failed' }],
    );
  });

  await t.test('an answer that stops half way is a timeout, not a success', async () => {
    const stalled = new DOMException('timed out', 'TimeoutError');
    github = () => Object.assign(new Response(), { json: () => Promise.reject(stalled) });
    assert.strictEqual((await send(report)).status, 504);
  });
});
