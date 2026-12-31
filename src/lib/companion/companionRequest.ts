/**
 * What the ways to ask the companion server share: the status of a refused request and a limit for
 * one that gets no answer [ID: LIB-COMPANION-REQUEST]
 */

export interface CompanionRequestInit extends RequestInit {
  /** Fails the request once the server was silent for so long; `SILENCE_LIMIT_MS` without it. */
  timeoutMs?: number;
}

/** Enough for a sleeping disk; the server answers most requests from memory (#2267). */
export const SILENCE_LIMIT_MS = 20_000;
/**
 * For answers the server gets from another one. Above its own 20 s per request, so that its reason
 * arrives; below the phone link's 60 s.
 */
export const RELAYED_LIMIT_MS = 50_000;
/** The server may install yt-dlp before it searches. */
export const YOUTUBE_LIMIT_MS = 120_000;

const TIMEOUT = 'API Request Timeout';
/** Whether a request was given up because the server stayed silent. */
export const isTimeout = (error: unknown): boolean =>
  error instanceof Error && error.message === TIMEOUT;

/** The text of an error without a reason; phones know a host from before #1340 by it. */
export const NO_REASON = 'API Request Failed';

/** The server answered, but not with success. No answer at all is another error. */
export class CompanionRequestError extends Error {
  readonly status: number;
  /** The server's own words; undefined when the answer had none, e.g. a proxy's error page. */
  readonly reason?: string;
  /** Names the failure for the app; not every route gives one, and it does not reach phones. */
  readonly code?: string;

  /** The whole answer, for fields beside the text (`suggestion` of a name clash); null when not JSON. */
  readonly body: unknown;

  constructor(
    status: number,
    reason?: string,
    text = NO_REASON,
    code?: string,
    body: unknown = null,
  ) {
    super(reason || text);
    this.status = status;
    this.reason = reason || undefined;
    this.code = code;
    this.body = body;
  }

  /**
   * The server does not know the route, as one from before the route was added. A route that ran and
   * did not find something names a reason ("Playlist not found").
   */
  get lacksRoute(): boolean {
    return this.status === 404 && !this.reason;
  }
}

/** Time to send a body at 50 kB/s: `fetch` does not say how far an upload is. */
function sendingMs(body: RequestInit['body']): number {
  const parts = body instanceof FormData ? [...body.values()] : [body];
  const bytes = parts.reduce((sum: number, part) => {
    if (typeof part === 'string') return sum + part.length;
    return part instanceof Blob ? sum + part.size : sum;
  }, 0);
  return bytes / 50;
}

/** The whole answer, with `onData` at each piece; one without a readable body is handed on as is. */
export async function received(res: Response, onData: () => void): Promise<Response> {
  if (!res.body) return res;
  const reader = res.body.getReader();
  const pieces: BlobPart[] = [];
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    onData();
    pieces.push(next.value);
  }
  const { status, statusText, headers } = res;
  // Chromium gives a 204 a readable body too, but takes none for a new one
  return new Response(pieces.length ? new Blob(pieces) : null, { status, statusText, headers });
}

/**
 * `fetchInTime` for a `read` that does not want the whole answer, such as the start of a song: it
 * gets the answer unread and calls `heard` at each piece it takes.
 */
export async function fetchUnread<T>(
  url: string,
  { timeoutMs, signal, ...init }: CompanionRequestInit,
  read: (res: Response, heard: () => void) => Promise<T>,
): Promise<T> {
  const limit = timeoutMs ?? SILENCE_LIMIT_MS + sendingMs(init.body);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(TIMEOUT)), limit);
  };
  const cancel = () => controller.abort(signal?.reason);
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  heard();
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    heard();
    return await read(res, heard);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/**
 * `fetch` that gives up on a server that stays silent (`timeoutMs`): before the answer, or in the
 * middle of it. A long answer over a slow connection may take as long as it needs (#2267). The time
 * a request waits in the browser for a free connection counts too: ask for many files in turns.
 */
export const fetchInTime = <T>(
  url: string,
  init: CompanionRequestInit,
  read: (res: Response) => Promise<T>,
): Promise<T> => fetchUnread(url, init, async (res, heard) => read(await received(res, heard)));

/** `fetchInTime` for a file: the answer, whole. */
export const fetchWhole = (url: string, init: CompanionRequestInit = {}): Promise<Response> =>
  fetchInTime(url, init, async (res) => res);
