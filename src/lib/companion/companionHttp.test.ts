// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionRequest } from './companionHttp';
import { CompanionRequestError, SILENCE_LIMIT_MS } from './companionRequest';
import { setHelperToken, setHelperUrl } from './companionSettings';
import { silentServer } from './testing/silentServer';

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

describe('a server that goes silent (#2267)', () => {
  const settled = vi.fn();
  const watch = (request: Promise<unknown>) => void request.then(settled, settled);
  const timeout = new Error('API Request Timeout');
  /** Sends `pieces`, one per `everyMs`, and then nothing more unless it `ends`. */
  const trickle = (pieces: string[], everyMs: number, ends: boolean) =>
    vi.fn<typeof fetch>(async (_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
          for (const piece of pieces) {
            await new Promise((resolve) => setTimeout(resolve, everyMs));
            controller.enqueue(new TextEncoder().encode(piece));
          }
          if (ends) controller.close();
        },
      });
      return new Response(body);
    });

  beforeEach(() => {
    vi.useFakeTimers();
    settled.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('ends a request without a limit of its own', async () => {
    vi.stubGlobal('fetch', silentServer());
    watch(companionRequest('/api/x'));
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(timeout);
  });

  it('lets a long answer come in slowly', async () => {
    const step = SILENCE_LIMIT_MS * 0.75;
    vi.stubGlobal('fetch', trickle(['{"a"', ':', '1}'], step, true));
    watch(companionRequest('/api/x'));
    await vi.advanceTimersByTimeAsync(3 * step);
    expect(settled).toHaveBeenCalledWith({ a: 1 });
  });

  it('ends an answer that stops in the middle', async () => {
    vi.stubGlobal('fetch', trickle(['{"a"'], 1000, false));
    watch(companionRequest('/api/x'));
    await vi.advanceTimersByTimeAsync(1000 + SILENCE_LIMIT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(timeout);
  });

  it('gives a large upload the time to be sent', async () => {
    vi.stubGlobal('fetch', silentServer());
    const form = new FormData();
    form.append('file', new File(['x'.repeat(1_000_000)], 'a.mp3'));
    for (const body of ['x'.repeat(1_000_000), form]) {
      settled.mockReset();
      watch(companionRequest('/api/x', { method: 'POST', body }));
      await vi.advanceTimersByTimeAsync(2 * SILENCE_LIMIT_MS - 1);
      expect(settled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(settled).toHaveBeenCalledWith(timeout);
    }
  });

  it("still follows the caller's signal", async () => {
    vi.stubGlobal('fetch', silentServer());
    const controller = new AbortController();
    watch(companionRequest('/api/x', { signal: controller.signal }));
    controller.abort(new Error('left the page'));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledWith(new Error('left the page'));
  });
});
