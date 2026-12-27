import https from 'node:https';
import http from 'node:http';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import type { IncomingMessage } from 'node:http';

const REQUEST_TIMEOUT_MS = 20_000;
/** Search pages and song texts are far smaller; more than this is not an answer we asked for. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

/** True for the error of an `AbortSignal.timeout()`, also when Node wraps it in an `AbortError`. */
export function isTimeoutError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === 'TimeoutError' || isTimeoutError(e.cause);
}

function decoderFor(res: IncomingMessage) {
  const enc = res.headers['content-encoding'];
  if (enc === 'gzip') return zlib.createGunzip();
  if (enc === 'deflate') return zlib.createInflate();
  if (enc === 'br') return zlib.createBrotliDecompress();
  return null;
}

/** The decoded body; rejects when the connection ends in the middle of it (#1491). */
async function readBody(res: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  const collect = async (source: AsyncIterable<Buffer>) => {
    for await (const chunk of source) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new Error('The answer is too large');
      chunks.push(chunk);
    }
  };
  const decoder = decoderFor(res);
  if (decoder) await pipeline(res, decoder, collect);
  else await pipeline(res, collect);
  return Buffer.concat(chunks).toString('utf-8');
}

/**
 * POSTs a form and always settles: rejects when the whole exchange takes longer than `timeoutMs`,
 * so a server that stops answering cannot block the download queue (#1531).
 */
export function httpsPost(
  url: string,
  bodyStr: string,
  extraHeaders?: Record<string, string>,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ status?: number; body: string; cookies: string[] }> {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const bodyBuf = Buffer.from(bodyStr);
    const fail = (e: unknown) =>
      reject(
        isTimeoutError(e)
          ? new Error(`${parsedUrl.hostname} did not answer in time`, { cause: e })
          : e,
      );
    const { request } = parsedUrl.protocol === 'http:' ? http : https;
    const req = request(
      parsedUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': bodyBuf.length,
          'User-Agent': 'Mozilla/5.0 (compatible)',
          'Accept-Encoding': 'gzip, deflate',
          ...extraHeaders,
        },
        signal: AbortSignal.timeout(timeoutMs),
      },
      (res) => {
        const cookies = res.headers['set-cookie'] || [];
        readBody(res).then((body) => resolve({ status: res.statusCode, body, cookies }), fail);
      },
    );
    req.on('error', fail);
    req.write(bodyBuf);
    req.end();
  });
}
