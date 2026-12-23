/**
 * What a guest scanned, pasted or typed to join a room [ID: LOGIC-PARTY-JOIN-INPUT] (#1284)
 *
 * Rooms are encrypted: only an invite link carries the key (ADR 0009), a room code alone does not.
 */
import { parseGameUrlParams } from '../../../modules/sharing';
import { roomKeyParam } from '../../../modules/sync/roomKeys';

export type JoinInput =
  /** An invite to a party room; `target` is its lobby in this app. */
  | { kind: 'invite'; target: string; roomId: string; roomKey: string }
  /** A room code, or a link without the key: names a room but cannot open it. */
  | { kind: 'code' }
  | { kind: 'other' };

const OTHER: JoinInput = { kind: 'other' };
const CODE = /^[A-Z0-9_-]{3,16}$/i;
const LOBBY_PATH = '/party';

/** The first link in a shared text such as "Come and play: https://…". */
const linkIn = (text: string): URL | null => {
  const link = /https?:\/\/\S+/i.exec(text)?.[0];
  try {
    return link ? new URL(link) : null;
  } catch {
    return null;
  }
};

export function readJoinInput(text: string): JoinInput {
  const url = linkIn(text);
  if (!url) {
    // Codes are read out in groups ("IZR 1MS"); "http" is somebody typing a link.
    const code = text.replace(/\s/g, '');
    return CODE.test(code) && !/^http/i.test(code) ? { kind: 'code' } : OTHER;
  }
  const path = url.hash.startsWith('#/') ? url.hash.slice(1).split('?')[0] : url.pathname;
  const params = parseGameUrlParams(url.search, url.hash);
  const roomId = params.get('room')?.toUpperCase().trim();
  if (path.replace(/\/$/, '') !== LOBBY_PATH || !roomId) return OTHER;
  const roomKey = params.get('key');
  if (!roomKey || !roomKeyParam(roomKey)) return { kind: 'code' };
  // Only the parameters are taken: the room opens in this app, whatever address the link has.
  // They stay in the fragment, as in the link itself.
  const target = `${LOBBY_PATH}#${LOBBY_PATH}?${params.toString()}`;
  return { kind: 'invite', target, roomId, roomKey };
}
