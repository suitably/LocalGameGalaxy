// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionRequest } from './companionHttp';
import { CompanionRequestError } from './companionRequest';
import { setHelperToken, setHelperUrl } from './companionSettings';

const fetchMock = vi.fn();
const answer = (status: number, text: string) =>
  fetchMock.mockResolvedValueOnce(new Response(text, { status }));

describe('companionRequest', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setHelperUrl('http://server:3000/');
    setHelperToken('secret');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    localStorage.clear();
  });

  it('keeps status, text and body of a refused request', async () => {
    answer(409, JSON.stringify({ error: 'Name taken', suggestion: 'Game (2)' }));
    const error = await companionRequest('/api/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CompanionRequestError);
    expect(error).toMatchObject({
      status: 409,
      message: 'Name taken',
      body: { error: 'Name taken', suggestion: 'Game (2)' },
    });
  });

  it('reads the `message` of a framework error and names the status otherwise', async () => {
    answer(400, JSON.stringify({ message: 'Bad input' }));
    await expect(companionRequest('/api/x')).rejects.toThrow('Bad input');
    answer(502, '<html>Bad gateway</html>');
    await expect(companionRequest('/api/x')).rejects.toThrow('HTTP 502');
  });

  it('sends the token, and a text body as JSON', async () => {
    answer(200, '{}');
    await companionRequest('/api/x', { method: 'POST', body: '[]' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://server:3000/api/x');
    expect(init.headers.get('Authorization')).toBe('Bearer secret');
    expect(init.headers.get('Content-Type')).toBe('application/json');
  });
});
