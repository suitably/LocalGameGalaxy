/**
 * What the ways to ask the companion server share: the status of a refused request and a limit for
 * one that gets no answer [ID: LIB-COMPANION-REQUEST]
 */

export interface CompanionRequestInit extends RequestInit {
  /** Fails the request when the server has not answered by then; without it, it waits on. */
  timeoutMs?: number;
}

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

/** `fetch` with the limit of `timeoutMs`, which includes reading the answer with `read`. */
export async function fetchInTime<T>(
  url: string,
  { timeoutMs, ...init }: CompanionRequestInit,
  read: (res: Response) => Promise<T>,
): Promise<T> {
  if (timeoutMs === undefined) return read(await fetch(url, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('API Request Timeout')), timeoutMs);
  try {
    return await read(await fetch(url, { ...init, signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}
