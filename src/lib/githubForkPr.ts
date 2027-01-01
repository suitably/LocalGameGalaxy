/**
 * Pull request to a public repository of somebody else, through a fork of the user
 * [ID: LIB-GITHUB-FORK-PR]
 */
import { failureOf, githubApiFetch, refusalOf, type GitHubFailure } from './github';

interface ForkFile {
  path: string;
  message: string;
  /**
   * The new text; the same text leaves the file out. `base` is the repository's own text, which
   * `text` is too unless it comes from the open pull request.
   */
  edit: (text: string, base: string) => string;
  /** The file may not exist yet: `edit` gets an empty text for it, and it is created. */
  isNew?: boolean;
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
  /** Names `branch` had before: an open pull request of one of them is continued. */
  formerBranches?: readonly string[];
  title: string;
  /** Title once the pull request holds more than one change. */
  titleOfSeveral: string;
  body: string;
  files: readonly ForkFile[];
}

/** Nothing to send: the repository, or the open pull request, already has other text there. */
export class NothingToChangeError extends Error {
  /** Address of the open pull request. */
  readonly pull?: string;
  constructor(message?: string, pull?: string) {
    super(message);
    this.pull = pull;
  }
}

class GitHubApiError extends Error {
  readonly status: number;
  readonly failure: GitHubFailure;
  constructor(status: number, failure: GitHubFailure) {
    super(failure.error);
    this.status = status;
    this.failure = failure;
  }
}

/** The open pull request lacks a file of the repository and cannot be brought up to date. */
export class OutdatedPullRequestError extends Error {}

/** Why `openForkPullRequest` failed, for `githubErrorText`. */
export const forkFailureOf = (error: unknown): GitHubFailure =>
  error instanceof GitHubApiError ? error.failure : failureOf(error);

interface OpenPull {
  number: number;
  html_url: string;
  body: string | null;
  /** Without a repository when the user has deleted the fork. */
  head: { repo: { full_name: string } | null };
}

const RETRIES = 6;
const RETRY_MS = 2000;

const hasStatus = (error: unknown, ...statuses: number[]): error is GitHubApiError =>
  error instanceof GitHubApiError && statuses.includes(error.status);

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
  const { token, repository, files } = request;
  let { branch } = request;
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const response = await githubApiFetch(path, token, {
      method,
      // GitHub lets browsers keep answers for a minute, but the next step needs the newest one.
      cache: 'no-store',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new GitHubApiError(response.status, await refusalOf(response));
    // 204: a merge that had nothing to do.
    return (response.status === 204 ? undefined : await response.json()) as T;
  };

  const { login } = await call<{ login: string }>('/user');
  const { default_branch: base } = await call<{ default_branch: string }>(`/repos/${repository}`);
  let open: OpenPull | undefined;
  for (const name of [request.branch, ...(request.formerBranches ?? [])]) {
    const pulls = await call<OpenPull[]>(
      `/repos/${repository}/pulls?state=open&head=${encodeURIComponent(`${login}:${name}`)}`,
    );
    open = pulls.find((pull) => pull.head.repo);
    if (!open) continue;
    branch = name;
    break;
  }

  const read = async (repo: string, path: string, ref: string) => {
    try {
      const { sha, content } = await call<{ sha: string; content: string }>(
        `/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`,
      );
      return { sha, text: decode(content) };
    } catch (error) {
      if (hasStatus(error, 404)) return null;
      throw error;
    }
  };
  const own = new Map<string, Awaited<ReturnType<typeof read>>>();
  for (const { path, isNew } of files) {
    const file = await read(repository, path, base);
    if (!file && !isNew) throw new GitHubApiError(404, { code: 'not_found', error: 'Not Found' });
    own.set(path, file);
  }
  /** What to write, on top of the open pull request as it is at `ref`. */
  const changesOn = async (ref: string) => {
    const changes = [];
    for (const { path, message, edit } of files) {
      const listed = own.get(path);
      const pulled = open?.head.repo ? await read(open.head.repo.full_name, path, ref) : listed;
      const text = (pulled ?? listed)?.text ?? '';
      const after = edit(text, listed?.text ?? '');
      if (after === text) continue;
      // GitHub creates a file that is sent without a `sha`.
      const change = { path, message, sha: pulled?.sha, content: encode(after) };
      changes.push({ ...change, isBehind: !pulled && Boolean(listed) });
    }
    return changes;
  };
  let changes = await changesOn(branch);
  if (!changes.length) throw new NothingToChangeError('Nothing to change', open?.html_url);

  // Only now: a fork is public, so there is none without something to send.
  const isOwn = repository.split('/')[0].toLowerCase() === login.toLowerCase();
  const fork =
    open?.head.repo?.full_name ??
    (isOwn
      ? repository
      : // For somebody who has a fork already, GitHub answers with that one.
        (await call<{ full_name: string }>(`/repos/${repository}/forks`, 'POST', {})).full_name);

  /** Runs `step` with the repository's newest commit, again while the fork does not know it yet. */
  const withNewestCommit = async <T>(step: (sha: string) => Promise<T>, ...early: number[]) => {
    const { object } = await call<{ object: { sha: string } }>(
      `/repos/${repository}/git/ref/heads/${base}`,
    );
    for (let attempt = 1; ; attempt++) {
      try {
        return await step(object.sha);
      } catch (error) {
        if (!hasStatus(error, ...early) || attempt === RETRIES) throw error;
        await call(`/repos/${fork}/merge-upstream`, 'POST', { branch: base }).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  };

  if (!open) {
    // A new fork takes a moment to fill, and an old one may not know the newest commit yet.
    await withNewestCommit(
      async (sha) => {
        try {
          await call(`/repos/${fork}/git/refs`, 'POST', { ref: `refs/heads/${branch}`, sha });
        } catch (error) {
          if (!(error instanceof GitHubApiError) || !/already exists/i.test(error.message))
            throw error;
          await call(`/repos/${fork}/git/refs/heads/${branch}`, 'PATCH', { sha, force: true });
        }
      },
      404,
      409,
      422,
    );
  } else if (changes.some(({ isBehind }) => isBehind)) {
    // A file newer than the branch. Creating it there too would end in a conflict, so the branch
    // gets the repository's commits: these, not the fork's own `base`, which may hold other work.
    try {
      const merged = await withNewestCommit(
        (sha) =>
          call<{ sha: string } | undefined>(`/repos/${fork}/merges`, 'POST', {
            base: branch,
            head: sha,
          }),
        404,
        422,
      );
      changes = await changesOn(merged?.sha ?? branch);
    } catch (error) {
      // 409: both changed the same lines. 403: for example a key that may not touch workflows.
      if (hasStatus(error, 403, 404, 409, 422)) throw new OutdatedPullRequestError(error.message);
      throw error;
    }
    if (changes.some(({ isBehind }) => isBehind))
      throw new OutdatedPullRequestError('The pull request has deleted the file');
  }

  for (const { path, message, sha, content } of changes)
    await call(`/repos/${fork}/contents/${path}`, 'PUT', { message, sha, content, branch });

  if (open) {
    await call(`/repos/${repository}/pulls/${open.number}`, 'PATCH', {
      title: request.titleOfSeveral,
      body: [open.body, request.body].filter(Boolean).join('\n\n---\n\n'),
      // The commits are in the pull request already; only its description is missing something.
    }).catch(() => {});
    return open.html_url;
  }
  const { html_url: address } = await call<OpenPull>(`/repos/${repository}/pulls`, 'POST', {
    title: request.title,
    head: `${login}:${branch}`,
    base,
    body: request.body,
  });
  return address;
}
