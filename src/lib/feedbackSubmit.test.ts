import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitFeedback, submitFeedbackWithLocalPat } from './feedbackSubmit';
import { getFeedbackRelay, type FeedbackRelay } from './feedbackRelay';
import { createGitHubIssue, hasGitHubPAT, resolveGitHubConfig } from './github';
import { getHelperToken, getHelperUrl } from './companion/companionSettings';

vi.mock('./feedbackRelay', () => ({ getFeedbackRelay: vi.fn(), hasFeedbackRelay: vi.fn() }));
vi.mock('./github', () => ({
  createGitHubIssue: vi.fn(),
  hasGitHubPAT: vi.fn(),
  resolveGitHubConfig: vi.fn(),
}));
vi.mock('./companion/companionSettings', () => ({
  getHelperToken: vi.fn(),
  getHelperUrl: vi.fn(),
  companionConnection: vi.fn(),
}));

const config = { owner: 'o', repo: 'r', token: 't' };
const issueUrl = 'https://github.com/o/r/issues/1';
const fetchMock = vi.fn();

const useSource = (source: 'local' | 'server' | 'none') => {
  vi.mocked(resolveGitHubConfig).mockReturnValue({
    source,
    config: source === 'local' ? config : null,
  } as ReturnType<typeof resolveGitHubConfig>);
  vi.mocked(hasGitHubPAT).mockReturnValue(source === 'local');
};
const useRelay = (relay: FeedbackRelay) => vi.mocked(getFeedbackRelay).mockReturnValue(relay);
const send = () => submitFeedback('Title', 'Body', 'idea');

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(getFeedbackRelay).mockReturnValue(null);
  vi.mocked(getHelperUrl).mockReturnValue('http://server:3000/');
  vi.mocked(getHelperToken).mockReturnValue('secret');
  vi.mocked(createGitHubIssue).mockResolvedValue({ success: true, issueUrl, number: 1 });
});
afterEach(() => vi.unstubAllGlobals());

describe('submitFeedback through a host relay', () => {
  it('returns the relay answer without asking GitHub itself', async () => {
    useSource('local');
    useRelay(async () => ({ success: true, issueUrl }));
    await expect(send()).resolves.toEqual({ success: true, issueUrl });
    expect(createGitHubIssue).not.toHaveBeenCalled();
  });

  it('uses the own token when the relay throws', async () => {
    useSource('local');
    useRelay(async () => {
      throw new Error('gone');
    });
    await expect(send()).resolves.toEqual({ success: true, issueUrl });
    expect(createGitHubIssue).toHaveBeenCalledWith(config, {
      title: '[Feedback] Title',
      body: 'Body',
      labels: ['user-feedback', 'enhancement'],
    });
  });

  it('says that nobody has a token', async () => {
    useSource('none');
    useRelay(async () => ({ success: false, code: 'no_token', error: 'x' }));
    await expect(send()).resolves.toMatchObject({
      code: 'no_token',
      error: expect.stringContaining('Neither the host nor this device'),
    });
  });

  it('passes another relay error on unchanged', async () => {
    useSource('none');
    useRelay(async () => ({ success: false, error: 'host is busy' }));
    await expect(send()).resolves.toEqual({ success: false, error: 'host is busy' });
  });
});

describe('submitFeedback through the companion server', () => {
  beforeEach(() => useSource('server'));
  const answer = (status: number, body: string) =>
    fetchMock.mockResolvedValue(new Response(body, { status }));

  it('posts the report with the token and the server type', async () => {
    answer(200, JSON.stringify({ issueUrl }));
    await expect(send()).resolves.toEqual({ success: true, issueUrl });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://server:3000/api/feedback');
    expect(init.headers.Authorization).toBe('Bearer secret');
    expect(JSON.parse(init.body)).toEqual({ title: 'Title', body: 'Body', type: 'feature' });
  });

  it('reports the server error', async () => {
    answer(400, JSON.stringify({ error: 'title is required' }));
    await expect(send()).resolves.toEqual({ success: false, error: 'title is required' });
  });

  it('reports a failed request', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(send()).resolves.toEqual({ success: false, error: 'Failed to fetch' });
  });

  it.each([502, 200])('names the status of an HTML answer (%i)', async (status) => {
    answer(status, '<html>proxy</html>');
    await expect(send()).resolves.toEqual({
      success: false,
      error: `Failed to submit feedback (HTTP ${status})`,
    });
  });
});

describe('without a connection', () => {
  beforeEach(() => useSource('none'));

  it('says so', async () => {
    await expect(send()).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining('No GitHub connection configured'),
    });
  });

  it('answers `no_token` to a host asked by a phone', async () => {
    await expect(submitFeedbackWithLocalPat('T', 'B')).resolves.toMatchObject({
      code: 'no_token',
    });
  });
});
