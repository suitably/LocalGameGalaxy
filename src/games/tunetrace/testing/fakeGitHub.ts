/** A GitHub that only exists here: the collection, the user's fork and its pull request. */
import { expect } from 'vitest';

const REPO = '/repos/andygruber/songseeker-hitster-playlists';
const FORK = '/repos/me/songseeker-hitster-playlists';
export const PULL = 'https://github.com/o/r/pull/1';
export const HEADER = 'Card#,Artist,Title,URL,Hashed Info,Youtube-Title,Year\n';
export const VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk';
// printf 'ClipChannel' | sha256sum
export const HASH = '38349b0dde0f3036d85ed7870e0d6d1c8703399f13efcb06c6768131d47d930c';

export const github = {
  collection: {} as Record<string, string>,
  /** Earlier versions of a file, oldest first. */
  history: {} as Record<string, string[]>,
  fork: null as Record<string, string> | null,
  pulls: [] as Array<Record<string, unknown>>,
};

export function resetGitHub() {
  github.collection = {
    'playlists.csv': 'File,Game\nhitster-pl-zzzz0001.csv,Known\n',
    'hitster-pl-zzzz0001.csv': `${HEADER}1,X,T,https://youtu.be/bcdefghijkl,h,V,1980\n`,
  };
  github.history = {};
  github.fork = null;
  github.pulls = [];
}

const versionsOf = (file: string) => [...(github.history[file] ?? []), github.collection[file]];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const base64 = (text: string) => Buffer.from(text).toString('base64');

/** Stands in for `fetch`. */
export async function answer(address: string, init: RequestInit = {}): Promise<Response> {
  const { collection, pulls } = github;
  const url = new URL(address);
  if (url.host === 'raw.githubusercontent.com') {
    const [ref, name] = url.pathname.split('/').slice(3);
    const file = ref === 'main' ? collection[name] : versionsOf(name)[Number(ref)];
    return new Response(file, { status: file === undefined ? 404 : 200 });
  }
  if (url.host === 'www.youtube.com') return json({ title: 'Clip', author_name: 'Channel' });
  expect(url.host).toBe('api.github.com');
  const { pathname } = url;
  const method = init.method ?? 'GET';
  const body = JSON.parse(String(init.body ?? '{}')) as Record<string, string>;
  if (pathname === `${REPO}/commits`) {
    const versions = versionsOf(url.searchParams.get('path')!);
    const newestFirst = versions.map((_, i) => ({ sha: String(i) })).reverse();
    return json(url.searchParams.get('page') === '1' ? newestFirst : []);
  }
  if (pathname === '/user') return json({ login: 'me' });
  if (pathname === REPO) return json({ default_branch: 'main' });
  if (pathname === `${REPO}/forks`) return json({ full_name: FORK.slice('/repos/'.length) });
  if (pathname === `${REPO}/git/ref/heads/main`) return json({ object: { sha: 'S' } });
  if (pathname === `${FORK}/git/refs`) {
    github.fork = { ...collection };
    return json({}, 201);
  }
  if (pathname.startsWith(`${REPO}/pulls`)) {
    if (method === 'GET')
      return json(pulls.filter(({ from }) => from === url.searchParams.get('head')));
    if (method === 'PATCH') Object.assign(pulls[0], body);
    else {
      const head = { repo: { full_name: FORK.slice('/repos/'.length) } };
      pulls.push({ ...body, from: body.head, number: 1, html_url: PULL, head });
    }
    return json(pulls[0]);
  }
  const [, repo, file] = /^(.*)\/contents\/(.*)$/.exec(pathname)!;
  const files = repo === FORK ? github.fork! : collection;
  if (method === 'PUT') {
    expect(repo).toBe(FORK);
    // GitHub wants the version that is replaced, and none for a new file.
    expect(body.sha).toBe(file in files ? `sha of ${file}` : undefined);
    files[file] = Buffer.from(body.content, 'base64').toString();
    return json({});
  }
  return file in files
    ? json({ sha: `sha of ${file}`, content: base64(files[file]) })
    : json({ message: 'Not Found' }, 404);
}
