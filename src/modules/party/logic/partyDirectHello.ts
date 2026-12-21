/**
 * What a guest says first on the host's room listener [ID: LOGIC-PARTY-DIRECT-HELLO]
 * (ADR-0014 path A)
 *
 * The listener accepts any device that reaches it, so the guest proves that it holds the room's
 * key: `proof` is a fixed text with room and player id, encrypted with the key (ADR-0009). The
 * host page decrypts it. A room without a key has no proof; the room id alone admits, which is
 * what the connection services give such a room too.
 */
import { decryptPayload, encryptPayload } from '../../sync';

const LABEL = 'nexumia-direct-join';
const MAX_ID_CHARS = 64;

export interface DirectHello {
  room: string;
  /** The party player id; the star addresses the guest by it. */
  id: string;
  proof?: string;
}

const proofText = (roomId: string, playerId: string): string => `${LABEL}\n${roomId}\n${playerId}`;

export async function createDirectHello(
  roomId: string,
  playerId: string,
  roomKey: string | null,
): Promise<DirectHello> {
  const hello: DirectHello = { room: roomId, id: playerId };
  if (roomKey) hello.proof = await encryptPayload(proofText(roomId, playerId), roomKey);
  return hello;
}

/** The player id to admit for `hello` in the host's room, or null to reject it. */
export async function admitDirectHello(
  hello: unknown,
  roomId: string,
  roomKey: string | null,
): Promise<string | null> {
  if (typeof hello !== 'object' || hello === null) return null;
  const { room, id, proof } = hello as Record<string, unknown>;
  if (room !== roomId || typeof id !== 'string' || id.length === 0 || id.length > MAX_ID_CHARS) {
    return null;
  }
  if (!roomKey) return id;
  if (typeof proof !== 'string') return null;
  return (await decryptPayload(proof, roomKey)) === proofText(roomId, id) ? id : null;
}
