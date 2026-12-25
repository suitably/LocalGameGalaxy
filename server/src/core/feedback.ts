import type { Context, Hono } from 'hono';
import { serverConfig } from '../config';
import { readJsonObject } from '../utils/body';
import { isTimeoutError } from '../utils/http';
import type { HonoEnv } from './types';

const GITHUB_TIMEOUT_MS = 20_000;

/** GitHub's limits for an issue. */
const TITLE_MAX = 256;
const BODY_MAX = 65_536;

const KINDS = new Map<unknown, { label?: string; prefix: string }>([
  ['bug', { label: 'bug', prefix: '[Bug]' }],
  ['feature', { label: 'enhancement', prefix: '[Feature Request]' }],
  ['suggestion', { label: 'question', prefix: '[Suggestion]' }],
]);

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** GitHub's own 401, 403 or 404 would read as "your server token is wrong", so always 502. */
const upstreamFailed = (c: Context<HonoEnv>, detail: string, upstreamStatus?: number) => {
  console.error('[Feedback] Failed:', upstreamStatus ?? '', detail);
  const error = upstreamStatus ? 'GitHub refused the report' : 'GitHub is not reachable';
  return c.json({ error: `${error}: ${detail}`, upstreamStatus }, 502);
};

/** `POST /api/feedback`: files a GitHub issue with the server's own GitHub token. */
export function registerFeedbackRoute(app: Hono<HonoEnv>): void {
  app.post('/api/feedback', async (c) => {
    const { title, body, type } =
      await readJsonObject<Record<'title' | 'body' | 'type', unknown>>(c);
    if (!isText(title) || !isText(body)) {
      return c.json({ error: 'Missing title or body' }, 400);
    }
    const kind = KINDS.get(type) ?? { prefix: '[Feedback]' };
    const issueTitle = `${kind.prefix} ${title}`;
    if (issueTitle.length > TITLE_MAX || body.length > BODY_MAX) {
      return c.json({ error: 'Title or body too long' }, 400);
    }

    const token = serverConfig.githubToken;
    if (!token) {
      return c.json(
        {
          error:
            'GitHub Token is not configured on the backend server. Please configure it in the server settings.',
          code: 'feedback_not_configured',
        },
        503,
      );
    }

    try {
      const repo = `${serverConfig.githubOwner}/${serverConfig.githubRepo}`;
      const response = await fetch(`https://api.github.com/repos/${repo}/issues`, {
        method: 'POST',
        headers: {
          Authorization: `token ${token}`,
          Accept: 'application/vnd.github.v3+json',
          'User-Agent': 'LocalGameGalaxy-Server',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: issueTitle,
          body,
          labels: ['user-feedback', ...(kind.label ? [kind.label] : [])],
        }),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });
      // a gateway in between answers HTML; an answer that stops half way is no success
      const data = (await response.json().catch((e: unknown) => {
        if (isTimeoutError(e)) throw e;
        return {};
      })) as {
        message?: string;
        html_url?: string;
        number?: number;
      };
      if (!response.ok) {
        return upstreamFailed(c, data.message || `HTTP ${response.status}`, response.status);
      }
      return c.json({ success: true, issueUrl: data.html_url, number: data.number });
    } catch (e: unknown) {
      if (isTimeoutError(e)) {
        console.error('[Feedback] Failed: GitHub did not answer in time');
        return c.json({ error: 'GitHub did not answer in time' }, 504);
      }
      return upstreamFailed(c, e instanceof Error ? e.message : String(e));
    }
  });
}
