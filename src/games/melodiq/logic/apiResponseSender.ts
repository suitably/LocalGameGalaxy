/**
 * The host's answer to a phone's `api_request` [ID: LOGIC-MELODIQ-API-RESPONSE-SENDER] (#2270)
 *
 * An answer goes out as `api_response_chunk` messages; `ApiChunkBuffer` on the phone joins them.
 * The browser refuses a message when about 16 MB wait on the connection, and pitch and commands
 * wait behind whatever is queued. So the parts are sent only as fast as the connection takes them.
 */
export interface ApiResponseSink {
  /** False if the connection did not take the message. */
  sendToPeer(peerId: string, data: unknown): boolean;
  /** Bytes that still wait to be sent to the peer; null when the peer is gone. */
  bufferedAmount(peerId: string): number | null;
}

/** What the phone gets besides the request's id (`PhoneApiResponse`). */
export interface ApiAnswer {
  status: number;
  data?: unknown;
  error?: string;
}

const CHUNK_CHARS = 16000;
/** Above this many waiting bytes the next part waits: little for a message to queue behind. */
export const MAX_WAITING_BYTES = 256 * 1024;
const POLL_MS = 20;

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, POLL_MS));

/** Resolves once at most `limit` bytes wait for the peer: false when it is gone. */
async function hasRoom(sink: ApiResponseSink, peerId: string, limit: number): Promise<boolean> {
  for (;;) {
    const waiting = sink.bufferedAmount(peerId);
    if (waiting === null) return false;
    if (waiting <= limit) return true;
    await pause();
  }
}

type SendOutcome = 'sent' | 'gone' | 'refused';

async function sendParts(
  sink: ApiResponseSink,
  peerId: string,
  reqId: unknown,
  answer: ApiAnswer,
  limit = MAX_WAITING_BYTES,
): Promise<SendOutcome> {
  const text = JSON.stringify({ type: 'api_response', reqId, ...answer });
  const total = Math.ceil(text.length / CHUNK_CHARS);
  for (let index = 0; index < total; index++) {
    if (!(await hasRoom(sink, peerId, limit))) return 'gone';
    const chunk = text.substring(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS);
    if (!sink.sendToPeer(peerId, { type: 'api_response_chunk', reqId, chunk, index, total })) {
      return 'refused';
    }
  }
  return 'sent';
}

/**
 * Sends the answer in parts. When the connection refuses one, the phone cannot complete the answer
 * any more and gets an error instead of waiting for its time limit.
 */
export async function sendApiResponse(
  sink: ApiResponseSink,
  peerId: string,
  reqId: unknown,
  answer: ApiAnswer,
): Promise<void> {
  if ((await sendParts(sink, peerId, reqId, answer)) !== 'refused') return;
  console.error('[Host] A part of an API answer was not sent to', peerId);
  // Behind the same full queue the error would be refused as well
  const limit = Math.min((sink.bufferedAmount(peerId) ?? 0) / 2, MAX_WAITING_BYTES);
  const failure = { status: 500, error: 'Answer not sent completely' };
  await sendParts(sink, peerId, reqId, failure, limit);
}
