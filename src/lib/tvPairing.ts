/**
 * Pairing the Nexumia TV app with a host phone [ID: LOGIC-TV-PAIRING]
 *
 * The app on an Android TV shows a short code (and the same code as QR). It waits in the WebRTC
 * pairing room of that code on the public signaling trackers; the host phone joins the room with
 * the code it typed or scanned and sends the screen route of its game. The TV opens it only when
 * it is a read-only screen (`role=screen` under `/games/`), so a guessed code can never open
 * anything else on the TV.
 */
import { DEFAULT_PUBLIC_TRACKERS } from './webrtc/trackerTypes';

/** Letters and digits without the look-alikes 0/O and 1/I. */
export const PAIRING_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PAIRING_CODE_LENGTH = 6;
/** Prefix of the text in the TV's QR code (`nexumia-tv:ABCDEF`). */
const QR_PREFIX = 'nexumia-tv:';
/** Both sides meet on the public trackers: the TV app has no tracker settings of the host. */
export const PAIRING_TRACKERS: string[] = [...DEFAULT_PUBLIC_TRACKERS];

/** Phone → TV: open this screen route. */
export interface TvPairOpenMessage {
  type: 'tvpair.open';
  route: string;
}
/** TV → phone: the answer to `tvpair.open`. */
export interface TvPairResultMessage {
  type: 'tvpair.opened' | 'tvpair.rejected';
}

/** A new random code; `randomValues(n)` returns n random integers (default: `crypto`). */
export function generatePairingCode(
  randomValues: (count: number) => ArrayLike<number> = (n) =>
    crypto.getRandomValues(new Uint32Array(n)),
): string {
  const values = randomValues(PAIRING_CODE_LENGTH);
  return Array.from(values, (v) => PAIRING_CODE_ALPHABET[v % PAIRING_CODE_ALPHABET.length]).join(
    '',
  );
}

/** The code for display: `ABC-DEF`. */
export function formatPairingCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/** The code in `input` (typed with spaces, dashes or lower case), or null when it is not one. */
export function normalizePairingCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== PAIRING_CODE_LENGTH) return null;
  return [...code].every((c) => PAIRING_CODE_ALPHABET.includes(c)) ? code : null;
}

/** Text of the TV's QR code. */
export const pairingQrText = (code: string): string => `${QR_PREFIX}${code}`;

/** The code from a scanned QR text or a typed code, or null. */
export function parsePairingInput(text: string): string | null {
  const trimmed = text.trim();
  const raw = trimmed.toLowerCase().startsWith(QR_PREFIX)
    ? trimmed.slice(QR_PREFIX.length)
    : trimmed;
  return normalizePairingCode(raw);
}

/** WebRTC room of a code (its info hash is derived from this text). */
export const pairingRoomId = (code: string): string => `nexumia-tv-pair-${code}`;

/**
 * The route the TV may open, or null. Only read-only game screens: an app path under `/games/`
 * with `role=screen`, no other origin. The fragment stays (a Melodiq screen's pass is in it).
 */
export function acceptScreenRoute(route: unknown): string | null {
  if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//')) return null;
  let url: URL;
  try {
    url = new URL(route, 'https://localhost');
  } catch {
    return null;
  }
  if (url.origin !== 'https://localhost') return null;
  if (!url.pathname.startsWith('/games/')) return null;
  if (url.searchParams.get('role') !== 'screen') return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * What the TV does with a phone's message: null for any other message, else the answer to send
 * and the route to open (null when the route is refused).
 */
export function answerOpenMessage(
  raw: unknown,
): { answer: TvPairResultMessage; route: string | null } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const message = raw as Partial<TvPairOpenMessage>;
  if (message.type !== 'tvpair.open') return null;
  const route = acceptScreenRoute(message.route);
  return { answer: { type: route ? 'tvpair.opened' : 'tvpair.rejected' }, route };
}

/** Whether `raw` is the TV's answer; `opened` true when it opened the route. */
export function readResultMessage(raw: unknown): { opened: boolean } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { type } = raw as { type?: unknown };
  if (type === 'tvpair.opened') return { opened: true };
  if (type === 'tvpair.rejected') return { opened: false };
  return null;
}
