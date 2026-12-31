import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  forkFailureOf,
  NothingToChangeError,
  openForkPullRequest,
  type ForkPullRequest,
} from './githubForkPr';

const REPO = '/repos/owner/list';
const FORK = '/repos/me/list';
const PULL = 'https://github.com/owner/list/pull/1';
const base64 = (text: string) => Buffer.from(text).toString('base64');
type Answer = [status: number, body: unknown];
let answers: Record<string, Answer | Answer[]>;
let calls: Array<{ call: string; body: Record<string, unknown> }>;

const request: ForkPullRequest = {
  token: 'key',
  repository: 'owner/list',
  branch: 'fixes',
  title: 'One',
  titleOfSeveral: 'Several',
  body: 'new',
  files: [
    { path: 'a.csv', message: 'm', edit: (text) => text.replace('ä', 'ö') },
    { path: 'b.csv', message: 'm', edit: (text) => text },
  ],
};

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answers = {
    'GET /user': [200, { login: 'me' }],
    [`GET ${REPO}`]: [200, { default_branch: 'main' }],
    [`GET ${REPO}/pulls?state=open&head=me%3Afixes`]: [200, []],
    [`POST ${REPO}/forks`]: [202, { full_name: 'me/list' }],
    [`GET ${REPO}/contents/a.csv?ref=main`]: [200, { sha: 'A', content: base64('\uFEFFä\r\n') }],
    [`GET ${REPO}/contents/b.csv?ref=main`]: [200, { sha: 'B', content: base64('b') }],
    [`GET ${REPO}/git/ref/heads/main`]: [200, { object: { sha: 'S' } }],
    [`POST ${FORK}/git/refs`]: [201, {}],
    [`PUT ${FORK}/contents/a.csv`]: [200, {}],
    [`POST ${REPO}/pulls`]: [201, { html_url: PULL }],
  };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const call = `${init.method} ${url.replace('https://api.github.com', '')}`;
    calls.push({ call, body: JSON.parse(String(init.body ?? '{}')) });
    const known = answers[call] ?? [404, { message: `unexpected ${call}` }];
    const [status, body] = (Array.isArray(known[0]) ? known.shift() : known) as Answer;
    return new Response(JSON.stringify(body), { status });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const bodyOf = (call: string) => calls.find((made) => made.call === call)?.body;

it('changes the files in a fork and opens a pull request', async () => {
  expect(await openForkPullRequest(request)).toBe(PULL);
  expect(bodyOf(`POST ${FORK}/git/refs`)).toEqual({ ref: 'refs/heads/fixes', sha: 'S' });
  expect(calls.filter(({ call }) => call.startsWith('PUT'))).toEqual([
    {
      call: `PUT ${FORK}/contents/a.csv`,
      body: { message: 'm', sha: 'A', branch: 'fixes', content: base64('\uFEFFö\r\n') },
    },
  ]);
  expect(bodyOf(`POST ${REPO}/pulls`)).toEqual({
    title: 'One',
    head: 'me:fixes',
    base: 'main',
    body: 'new',
  });
});

it('adds to the pull request that is open', async () => {
  answers[`GET ${REPO}/pulls?state=open&head=me%3Afixes`] = [
    200,
    [{ number: 1, html_url: PULL, body: 'old', head: { repo: { full_name: 'me/list' } } }],
  ];
  answers[`GET ${FORK}/contents/a.csv?ref=fixes`] = [200, { sha: 'A2', content: base64('ä') }];
  answers[`GET ${FORK}/contents/b.csv?ref=fixes`] = [200, { sha: 'B', content: base64('b') }];
  answers[`PATCH ${REPO}/pulls/1`] = [200, {}];
  expect(await openForkPullRequest(request)).toBe(PULL);
  expect(bodyOf(`PATCH ${REPO}/pulls/1`)).toEqual({ title: 'Several', body: 'old\n\n---\n\nnew' });
  expect(bodyOf(`POST ${FORK}/git/refs`)).toBeUndefined();

  // The commit is in the pull request: a failure of the description is no failure.
  answers[`PATCH ${REPO}/pulls/1`] = [502, {}];
  expect(await openForkPullRequest(request)).toBe(PULL);
});

it('shows the edit the text of the repository next to that of the open pull request', async () => {
  const pull = { number: 1, html_url: PULL, body: '', head: { repo: { full_name: 'me/list' } } };
  answers[`GET ${REPO}/pulls?state=open&head=me%3Afixes`] = [200, [pull]];
  answers[`GET ${FORK}/contents/a.csv?ref=fixes`] = [200, { sha: 'A2', content: base64('ö') }];
  answers[`PATCH ${REPO}/pulls/1`] = [200, {}];
  const edit = vi.fn(() => 'ü');
  await openForkPullRequest({ ...request, files: [{ path: 'a.csv', message: 'm', edit }] });
  expect(edit).toHaveBeenCalledWith('ö', '\uFEFFä\r\n');
  expect(bodyOf(`PUT ${FORK}/contents/a.csv`)).toMatchObject({ sha: 'A2', content: base64('ü') });
});

it('waits for a new fork and starts an old branch again', async () => {
  answers[`POST ${FORK}/git/refs`] = [
    [404, { message: 'Not Found' }],
    [422, { message: 'Reference already exists' }],
  ];
  answers[`PATCH ${FORK}/git/refs/heads/fixes`] = [200, {}];
  const done = openForkPullRequest(request);
  await vi.advanceTimersByTimeAsync(2000);
  expect(await done).toBe(PULL);
  expect(bodyOf(`PATCH ${FORK}/git/refs/heads/fixes`)).toEqual({ sha: 'S', force: true });
});

it('writes nothing when there is nothing to change or the key is refused', async () => {
  await expect(
    openForkPullRequest({ ...request, files: [request.files[1]] }),
  ).rejects.toBeInstanceOf(NothingToChangeError);
  expect(calls.some(({ call }) => /^(PUT|PATCH|POST)|refs/.test(call))).toBe(false);
  answers['GET /user'] = [401, { message: 'Bad credentials' }];
  const refused = await openForkPullRequest(request).catch(forkFailureOf);
  expect(refused).toEqual({ code: 'denied', error: 'Bad credentials' });
});

it('creates a file that may be missing, and refuses any other missing file', async () => {
  const fresh = { path: 'new.csv', message: 'm', edit: (text: string) => `${text}x`, isNew: true };
  answers[`GET ${REPO}/contents/new.csv?ref=main`] = [404, { message: 'Not Found' }];
  answers[`PUT ${FORK}/contents/new.csv`] = [201, {}];
  expect(await openForkPullRequest({ ...request, files: [fresh] })).toBe(PULL);
  expect(bodyOf(`PUT ${FORK}/contents/new.csv`)).toEqual({
    message: 'm',
    branch: 'fixes',
    content: base64('x'),
  });

  const missing = openForkPullRequest({ ...request, files: [{ ...fresh, isNew: false }] });
  await expect(missing).rejects.toThrow('Not Found');
  answers[`GET ${REPO}/contents/new.csv?ref=main`] = [502, { message: 'Bad gateway' }];
  await expect(openForkPullRequest({ ...request, files: [fresh] })).rejects.toThrow('Bad gateway');
});
