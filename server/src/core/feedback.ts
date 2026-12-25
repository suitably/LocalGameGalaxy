import type { Hono } from 'hono';
import { serverConfig } from '../config';
import { readJsonObject } from '../utils/body';
import { isTimeoutError } from '../utils/http';
import type { HonoEnv } from './types';

const GITHUB_TIMEOUT_MS = 20_000;

/** `POST /api/feedback`: files a GitHub issue with the server's own GitHub token. */
export function registerFeedbackRoute(app: Hono<HonoEnv>): void {
  app.post('/api/feedback', async (c) => {
    const body = await readJsonObject<{
      title?: string;
      body?: string;
      type?: string;
    }>(c);
    const { title, body: issueBody, type } = body;
    if (!title || !issueBody) {
      return c.json({ error: 'Missing title or body' }, 400);
    }

    const token = serverConfig.githubToken;
    const owner = serverConfig.githubOwner;
    const repo = serverConfig.githubRepo;

    if (!token) {
      return c.json(
        {
          error:
            'GitHub Token is not configured on the backend server. Please configure it in the server settings.',
        },
        400,
      );
    }

    const labels = ['user-feedback'];
    let prefix = '[Feedback]';

    if (type === 'bug') {
      labels.push('bug');
      prefix = '[Bug]';
    } else if (type === 'feature') {
      labels.push('enhancement');
      prefix = '[Feature Request]';
    } else if (type === 'suggestion') {
      labels.push('question');
      prefix = '[Suggestion]';
    }

    try {
      const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues`, {
        method: 'POST',
        headers: {
          Authorization: `token ${token}`,
          Accept: 'application/vnd.github.v3+json',
          'User-Agent': 'LocalGameGalaxy-Server',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: `${prefix} ${title}`,
          body: issueBody,
          labels,
        }),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });

      const data = (await response.json()) as {
        message?: string;
        html_url?: string;
        number?: number;
      };

      if (!response.ok) {
        console.error('[GitHub API Error]', data);
        return c.json(
          { error: data.message || 'Failed to create GitHub issue' },
          response.status as 400 | 500,
        );
      }

      return c.json({ success: true, issueUrl: data.html_url, number: data.number });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[Feedback Error]', msg);
      if (isTimeoutError(e)) return c.json({ error: 'GitHub did not answer in time' }, 504);
      return c.json({ error: `Failed to submit feedback: ${msg}` }, 500);
    }
  });
}
