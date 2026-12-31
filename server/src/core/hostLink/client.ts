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
export class WrongHostError extends Error {}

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
}

const HANDSHAKE_TIMEOUT_MS = 10_000;

/** One connection per request: a full handshake, so the other key is checked every time. */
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
      const certificate = socket.getPeerX509Certificate();
      if (!certificate || keyFingerprint(certificate.publicKey) !== this.target.fingerprint) {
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
function bodyOf(res: http.IncomingMessage): ReadableStream<Uint8Array> {
  let over = false;
  return new ReadableStream<Uint8Array>(
    {
      start: (controller) => {
        res.on('data', (chunk: Buffer) => {
          if (over) return;
          controller.enqueue(new Uint8Array(chunk));
          if ((controller.desiredSize ?? 0) <= 0) res.pause();
        });
        const fail = (cause?: unknown) => {
          if (over) return;
          over = true;
          controller.error(new TypeError('terminated', { cause }));
        };
        res.once('end', () => {
          if (over) return;
          over = true;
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
        res.resume();
      },
      cancel: () => {
        over = true;
        res.destroy();
      },
    },
    { highWaterMark: 4 },
  );
}

export function linkFetch(
  target: LinkTarget,
  path: string,
  { method = 'GET', headers, body, signal }: LinkRequest = {},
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
    req.once('response', (res) => {
      const status = res.statusCode ?? 502;
      const empty = method === 'HEAD' || status === 204 || status === 304;
      if (empty) res.resume();
      const answer = new Headers();
      for (const [name, value] of Object.entries(res.headers)) {
        if (value !== undefined) answer.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      resolve(new Response(empty ? null : bodyOf(res), { status, headers: answer }));
    });
    req.on('error', (error) => {
      source?.destroy();
      reject(signal?.aborted ? signal.reason : error);
    });
    if (!source) {
      req.end(body as string | undefined);
      return;
    }
    source.once('error', (error) => req.destroy(error));
    source.pipe(req);
  });
}
