/** Servers that go silent (#2267) or are slow, as stand-ins for `fetch`. */
import { vi } from 'vitest';

/** Rejects only when the caller gives up, as the real `fetch` does. */
export const silentServer = () =>
  vi.fn<typeof fetch>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }),
  );

/** Sends `pieces`, one per `everyMs`, and then nothing more unless it `ends`. */
export const tricklingServer = (pieces: BlobPart[], everyMs: number, ends: boolean) =>
  vi.fn<typeof fetch>(async (_url, init) => {
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        for (const piece of pieces) {
          await new Promise((resolve) => setTimeout(resolve, everyMs));
          controller.enqueue(new Uint8Array(await new Blob([piece]).arrayBuffer()));
        }
        if (ends) controller.close();
      },
    });
    return new Response(body);
  });

/** Answers each request after `ms`, six at a time as a browser asks one server; the others wait. */
export const slowServer = (ms: number) => {
  let open = 0;
  const queue: (() => void)[] = [];
  const slowly = async () => {
    if (open === 6) await new Promise<void>((resolve) => queue.push(resolve));
    else open += 1;
    await new Promise((resolve) => setTimeout(resolve, ms));
    const next = queue.shift();
    if (next) next();
    else open -= 1;
    return new Response(new Uint8Array([1, 2, 3]));
  };
  // a request that is given up while it waits for a connection rejects
  const givenUp = silentServer();
  return vi.fn<typeof fetch>((url, init) => Promise.race([slowly(), givenUp(url, init)]));
};
