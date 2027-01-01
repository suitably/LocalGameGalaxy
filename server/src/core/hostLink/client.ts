import http from 'node:http';
import https from 'node:https';
import { Readable, type Duplex } from 'node:stream';
import tls from 'node:tls';
import { keyFingerprint } from './certificate';
import type { HostIdentity } from './identity';

/**
 * A request to another host's TLS port (ADR-0015 decision 4). This host presents its certificate
 * and accepts only the key whose fingerprint it pinned: no authority, no host name check, and
 * nothing is sent before the key is checked. The answer is a `Response`, as `fetch` gives one.
 */

/** Another key answers at the address: not the paired host. */
class WrongHostError extends Error {}

export interface LinkTarget {
  /** `host:port` of the other host's TLS port; an IPv6 address in brackets. */
  address: string;
  /** SHA-256 of the other host's public key. */
  fingerprint: string;
  identity: Pick<HostIdentity, 'key' | 'cert'>;
}

export interface LinkRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string | ReadableStream<Uint8Array>;
  signal?: AbortSignal;
  /** How long the answer may take after the last byte sent. */
  answerWithinMs?: number;
  /** How long an answer that is being read may stay silent. */
  idleMs?: number;
}

const HANDSHAKE_TIMEOUT_MS = 10_000;
/** Generous: the other side hashes a whole item before it answers. */
const ANSWER_WITHIN_MS = 10 * 60_000;
const IDLE_MS = 5 * 60_000;

/** One connection per request: a full handshake, so the other key is checked every time. */
/** The fingerprint of the certificate the other side sent; null when it cannot be read. */
function peerFingerprint(socket: tls.TLSSocket): string | null {
  try {
    const certificate = socket.getPeerX509Certificate();
    return certificate ? keyFingerprint(certificate.publicKey) : null;
  } catch {
    return null;
  }
}

class PinnedAgent extends https.Agent {
  constructor(private readonly target: LinkTarget) {
    super({ keepAlive: false });
  }

  override createConnection(
    options: http.ClientRequestArgs,
    callback?: (err: Error | null, stream: Duplex) => void,
  ): Duplex | null | undefined {
    const done = callback as (err: Error | null, stream?: Duplex) => void;
    const socket = tls.connect({
      host: String(options.host),
      port: Number(options.port),
      key: this.target.identity.key,
      cert: this.target.identity.cert,
      minVersion: 'TLSv1.3',
      rejectUnauthorized: false,
    });
    const fail = (error: Error) => {
      // a late error of a socket nobody uses must not end the process
      socket.on('error', () => undefined);
      socket.destroy();
      done(error);
    };
    const timer = setTimeout(
      () => fail(new Error('The TLS handshake took too long.')),
      HANDSHAKE_TIMEOUT_MS,
    );
    socket.once('error', (error) => {
      clearTimeout(timer);
      fail(error);
    });
    socket.once('secureConnect', () => {
      clearTimeout(timer);
      socket.removeAllListeners('error');
      if (peerFingerprint(socket) !== this.target.fingerprint) {
        fail(new WrongHostError('Another device answers at this address.'));
        return;
      }
      done(null, socket);
    });
    return undefined;
  }
}

/**
 * The body, failing like `fetch` does (a `TypeError`) when the connection is lost. Not
 * `Readable.toWeb`: that throws outside any handler when a body is cancelled with data in flight.
 */
function bodyOf(res: http.IncomingMessage, idleMs: number): ReadableStream<Uint8Array> {
  let over = false;
  let timer: NodeJS.Timeout | undefined;
  const rest = () => clearTimeout(timer);
  // only while the reader waits for data: a player that pauses is not the other host's silence
  const wait = () => {
    rest();
    timer = setTimeout(() => res.destroy(), idleMs);
  };
  return new ReadableStream<Uint8Array>(
    {
      start: (controller) => {
        res.on('data', (chunk: Buffer) => {
          if (over) return;
          controller.enqueue(new Uint8Array(chunk));
          if ((controller.desiredSize ?? 0) > 0) wait();
          else {
            rest();
            res.pause();
          }
        });
        const fail = (cause?: unknown) => {
          if (over) return;
          over = true;
          rest();
          controller.error(new TypeError('terminated', { cause }));
        };
        res.once('end', () => {
          if (over) return;
          over = true;
          rest();
          controller.close();
        });
        res.once('error', fail);
        // closed without its end: the connection was lost
        res.once('close', () => {
          if (!res.complete) fail();
        });
        res.pause();
      },
      pull: () => {
        if (!over) wait();
        res.resume();
      },
      cancel: () => {
        over = true;
        rest();
        res.destroy();
      },
    },
    { highWaterMark: 4 },
  );
}

/** Statuses whose answer has no body (`Response` refuses one). */
const NO_BODY = [204, 205, 304];

/** Throws for a status outside 200–599 and for headers `Headers` refuses. */
function answerOf(res: http.IncomingMessage, method: string, idleMs: number): Response {
  const status = res.statusCode ?? 502;
  const empty = method === 'HEAD' || NO_BODY.includes(status);
  const headers = new Headers();
  for (const [name, value] of Object.entries(res.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  if (empty) res.resume();
  return new Response(empty ? null : bodyOf(res, idleMs), { status, headers });
}

export function linkFetch(
  target: LinkTarget,
  path: string,
  {
    method = 'GET',
    headers,
    body,
    signal,
    answerWithinMs = ANSWER_WITHIN_MS,
    idleMs = IDLE_MS,
  }: LinkRequest = {},
): Promise<Response> {
  const url = new URL(path, `https://${target.address}`);
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const req = https.request(url, {
      method,
      headers,
      agent: new PinnedAgent(target),
      signal,
    });
    const source =
      body === undefined || typeof body === 'string'
        ? undefined
        : Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]);
    let timer: NodeJS.Timeout | undefined;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => req.destroy(new TypeError('The other host did not answer in time.')),
        answerWithinMs,
      );
    };
    wait();
    // "101 Switching Protocols" is no answer, and nothing else would end the request
    req.once('upgrade', (_res, socket) => {
      socket.destroy();
      reject(new TypeError('The other host sent an unusable answer.'));
    });
    req.once('close', () => {
      clearTimeout(timer);
      reject(new TypeError('The other host closed the connection without an answer.'));
    });
    req.once('response', (res) => {
      clearTimeout(timer);
      // what the other host sends may be anything; a throw here would end the process
      try {
        resolve(answerOf(res, method, idleMs));
      } catch (e: unknown) {
        req.destroy();
        reject(new TypeError('The other host sent an unusable answer.', { cause: e }));
      }
    });
    req.on('error', (error) => {
      source?.destroy();
      reject(signal?.aborted ? signal.reason : error);
    });
    if (!source) {
      req.end(body as string | undefined);
      return;
    }
    source.on('error', (error) => req.destroy(error));
    source.pipe(req);
    source.on('data', wait);
  });
}
