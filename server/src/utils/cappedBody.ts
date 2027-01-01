/**
 * Reading an answer of another host, which is not trusted: never more than `maxBytes`, whatever it
 * announces (a chunked answer announces nothing).
 */

/** The largest answer that is an error, a status or a token. */
export const SMALL_ANSWER_BYTES = 64 * 1024;

/** The body as text; null when it is larger than `maxBytes`, cut off or not there. */
export async function readCapped(res: Response, maxBytes: number): Promise<string | null> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks).toString('utf-8');
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
}

/** The body as JSON; null when it is none or larger than `maxBytes`. */
export async function readCappedJson(
  res: Response,
  maxBytes: number = SMALL_ANSWER_BYTES,
): Promise<unknown> {
  const text = await readCapped(res, maxBytes);
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
