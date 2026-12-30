/** In Node's environment: its `Response` refuses what a browser's does, happy-dom's takes it. */
import { afterEach, expect, it, vi } from 'vitest';
import { fetchInTime } from './companionRequest';

afterEach(() => vi.unstubAllGlobals());

it('takes an answer without content, whose body Chromium still lets one read (#2267)', async () => {
  const answer = new Response(null, { status: 204 });
  Object.defineProperty(answer, 'body', { value: new Blob([]).stream() });
  vi.stubGlobal('fetch', async () => answer);
  const read = async (res: Response) => [res.status, await res.text()];
  await expect(fetchInTime('http://server/api/x', {}, read)).resolves.toEqual([204, '']);
});
