/** Servers that take every connection and then go silent (#2267), as stand-ins for `fetch`. */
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
