/**
 * Pull request to a public repository of somebody else, through a fork of the user
 * [ID: LIB-GITHUB-FORK-PR]
 */
import { githubApiFetch } from './github';

interface ForkFile {
  path: string;
  message: string;
  /** The new text; the same text leaves the file out. */
  edit: (text: string) => string;
}

export interface ForkPullRequest {
  token: string;
  /** `owner/name` */
  repository: string;
  /**
   * Branch in the fork, only for this purpose: while its pull request is open, further changes are
   * added to it; otherwise it starts again from the repository's own branch.
   */
  branch: string;
  title: string;
  /** Title once the pull request holds more than one change. */
  titleOfSeveral: string;
  body: string;
  files: readonly ForkFile[];
}

/** Nothing to send: the repository already has other text there. */
export class NothingToChangeError extends Error {}

class GitHubApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface OpenPull {
  number: number;
  html_url: string;
  body: string | null;
}

const RETRIES = 6;
const RETRY_MS = 2000;

function decode(base64: string): string {
  const bytes = Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

function encode(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Opens the pull request, or adds to the one that is open, and returns its address. */
export async function openForkPullRequest(request: ForkPullRequest): Promise<string> {
  const { token, repository, branch, files } = request;
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const response = await githubApiFetch(path, token, {
      method,
      // GitHub lets browsers keep answers for a minute, but the next step needs the newest one.
      cache: 'no-store',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
    if (!response.ok || !data)
      throw new GitHubApiError(response.status, data?.message ?? `HTTP ${response.status}`);
    return data;
  };

  const { login } = await call<{ login: string }>('/user');
  const { default_branch: base } = await call<{ default_branch: string }>(`/repos/${repository}`);
  const head = `${login}:${branch}`;
  const [open] = await call<OpenPull[]>(
    `/repos/${repository}/pulls?state=open&head=${encodeURIComponent(head)}`,
  );
  const isOwn = repository.split('/')[0].toLowerCase() === login.toLowerCase();
  // For somebody who has a fork already, GitHub answers with that one.
  const fork = isOwn
    ? repository
    : (await call<{ full_name: string }>(`/repos/${repository}/forks`, 'POST', {})).full_name;

  const source = open ? { repo: fork, ref: branch } : { repo: repository, ref: base };
  const changes = [];
  for (const { path, message, edit } of files) {
    const file = await call<{ sha: string; content: string }>(
      `/repos/${source.repo}/contents/${path}?ref=${encodeURIComponent(source.ref)}`,
    );
    const before = decode(file.content);
    const after = edit(before);
    if (after !== before) changes.push({ path, message, sha: file.sha, content: encode(after) });
  }
  if (!changes.length) throw new NothingToChangeError('Nothing to change');

  if (!open) {
    const { object } = await call<{ object: { sha: string } }>(
      `/repos/${repository}/git/ref/heads/${base}`,
    );
    const startBranch = async () => {
      try {
        await call(`/repos/${fork}/git/refs`, 'POST', {
          ref: `refs/heads/${branch}`,
          sha: object.sha,
        });
      } catch (error) {
        if (!(error instanceof GitHubApiError) || !/already exists/i.test(error.message))
          throw error;
        await call(`/repos/${fork}/git/refs/heads/${branch}`, 'PATCH', {
          sha: object.sha,
          force: true,
        });
      }
    };
    // A new fork takes a moment to fill, and an old one may not know the newest commit yet.
    for (let attempt = 1; ; attempt++) {
      try {
        await startBranch();
        break;
      } catch (error) {
        const isEarly = error instanceof GitHubApiError && [404, 409, 422].includes(error.status);
        if (!isEarly || attempt === RETRIES) throw error;
        await call(`/repos/${fork}/merge-upstream`, 'POST', { branch: base }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  }

  for (const { path, ...change } of changes)
    await call(`/repos/${fork}/contents/${path}`, 'PUT', { ...change, branch });

  if (open) {
    await call(`/repos/${repository}/pulls/${open.number}`, 'PATCH', {
      title: request.titleOfSeveral,
      body: [open.body, request.body].filter(Boolean).join('\n\n---\n\n'),
    });
    return open.html_url;
  }
  const { html_url: address } = await call<OpenPull>(`/repos/${repository}/pulls`, 'POST', {
    title: request.title,
    head,
    base,
    body: request.body,
  });
  return address;
}
