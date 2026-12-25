import type { Context, Hono } from 'hono';
import type { GalaxyPlugin, ServerConfig, HonoEnv } from '../../core/types';

interface RoomSession {
  roomId: string;
  hostId: string;
  gameType: string;
  createdAt: number;
  updatedAt: number;
  players: Map<string, { id: string; name: string; joinedAt: number; isHost: boolean }>;
  state: unknown;
  /** Secrets, kept apart from `players` so that no player list can contain them. */
  hostToken: string;
  playerTokens: Map<string, string>;
}

const newToken = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

/** Constant-time comparison for equally long strings (Web Crypto runtimes lack `timingSafeEqual`). */
const sameToken = (given: string, expected: string): boolean => {
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ (given.charCodeAt(i) || 0);
  }
  return diff === 0;
};

/** The caller's token: header `X-Room-Token` or body `token`. */
const roomToken = (c: Context<HonoEnv>, body: Record<string, unknown>): string => {
  const header = c.req.header('X-Room-Token');
  if (header) return header;
  return typeof body.token === 'string' ? body.token : '';
};

const isHost = (room: RoomSession, token: string): boolean => sameToken(token, room.hostToken);

/** Whether the caller may act as `playerId`: the host's and taken ids need a token. */
const mayActAs = (room: RoomSession, playerId: string, token: string): boolean => {
  if (playerId !== room.hostId && !room.players.has(playerId)) return true;
  const own = room.playerTokens.get(playerId);
  return isHost(room, token) || (own !== undefined && sameToken(token, own));
};

/** Adds or renames a player and returns the token of that id. */
const seatPlayer = (room: RoomSession, id: string, name: string): string => {
  room.players.set(id, { id, name, joinedAt: Date.now(), isHost: id === room.hostId });
  const token = room.playerTokens.get(id) ?? newToken();
  room.playerTokens.set(id, token);
  room.updatedAt = Date.now();
  return token;
};

/** The routes need no API key, so what they keep in memory is limited (#1534). */
export const RELAY_LIMITS = { rooms: 500, playersPerRoom: 64, stateChars: 64 * 1024 } as const;

const isStateTooLarge = (state: unknown): boolean =>
  state !== undefined && JSON.stringify(state).length > RELAY_LIMITS.stateChars;

/** Whether there is no seat left for a player who is not in the room yet. */
const isRoomFull = (room: RoomSession, playerId: string): boolean =>
  !room.players.has(playerId) && room.players.size >= RELAY_LIMITS.playersPerRoom;

const ROOM_FULL = { error: 'Room full' };
const STATE_TOO_LARGE = { error: 'Room state too large' };
const DENIED = { error: 'Missing or wrong room token' };

const activeRooms = new Map<string, RoomSession>();

// Cleanup stale rooms (inactive > 4 hours)
const cleanupInterval = setInterval(
  () => {
    const now = Date.now();
    for (const [roomId, room] of activeRooms.entries()) {
      if (now - room.updatedAt > 4 * 60 * 60 * 1000) {
        activeRooms.delete(roomId);
      }
    }
  },
  30 * 60 * 1000,
);
cleanupInterval.unref();

export const relayPlugin: GalaxyPlugin = {
  id: 'relay',
  name: 'P2P Signaling & Room Relay',
  version: '1.0.0',
  description: 'Lightweight room coordinator and WebRTC signaling relay for all Galaxy games',

  init(app: Hono<HonoEnv>, _config: ServerConfig) {
    // Helper to sanitize strings
    const sanitizeStr = (val: any, maxLength: number, defaultVal: string): string => {
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed.length > 0) {
          return trimmed.substring(0, maxLength);
        }
      }
      return defaultVal;
    };

    // JSON body as an object; `null`, arrays, primitives and invalid JSON become `{}`
    const readBody = async (c: Context<HonoEnv>): Promise<Record<string, unknown>> => {
      const body: unknown = await c.req.json().catch(() => ({}));
      return body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    };

    // Create or get room
    app.post('/api/relay/rooms', async (c) => {
      const body = await readBody(c);

      const roomId = sanitizeStr(
        body.roomId,
        32,
        Math.random().toString(36).substring(2, 9).toUpperCase(),
      );
      const hostId = sanitizeStr(
        body.hostId,
        64,
        `host_${Math.random().toString(36).substring(2, 8)}`,
      );
      const gameType = sanitizeStr(body.gameType, 64, 'generic');
      const hostName = sanitizeStr(body.hostName, 64, '');

      const existing = activeRooms.get(roomId);
      if (!existing) {
        if (activeRooms.size >= RELAY_LIMITS.rooms) return c.json({ error: 'Relay full' }, 503);
        if (isStateTooLarge(body.initialState)) return c.json(STATE_TOO_LARGE, 413);
      }
      const room: RoomSession = existing ?? {
        roomId,
        hostId,
        gameType,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        players: new Map(),
        state: body.initialState || null,
        hostToken: newToken(),
        playerTokens: new Map(),
      };
      if (!existing) activeRooms.set(roomId, room);

      // a create call on an existing room only joins it; the host stays the room's creator
      let playerToken: string | undefined;
      if (hostName) {
        if (existing && !mayActAs(room, hostId, roomToken(c, body))) return c.json(DENIED, 403);
        if (isRoomFull(room, hostId)) return c.json(ROOM_FULL, 409);
        playerToken = seatPlayer(room, hostId, hostName);
      }

      return c.json({
        success: true,
        roomId,
        hostId,
        // only the call that created the room learns the host token
        hostToken: existing ? undefined : room.hostToken,
        playerToken,
        players: Array.from(room.players.values()),
        state: room.state,
      });
    });

    // Get room details
    app.get('/api/relay/rooms/:roomId', (c) => {
      const roomId = c.req.param('roomId');
      const room = activeRooms.get(roomId);
      if (!room) {
        return c.json({ error: 'Room not found' }, 404);
      }
      return c.json({
        roomId: room.roomId,
        hostId: room.hostId,
        gameType: room.gameType,
        players: Array.from(room.players.values()),
        state: room.state,
        updatedAt: room.updatedAt,
      });
    });

    // Join room
    app.post('/api/relay/rooms/:roomId/join', async (c) => {
      const roomId = c.req.param('roomId');
      const body = await readBody(c);

      const playerId = sanitizeStr(
        body.playerId,
        64,
        `p_${Math.random().toString(36).substring(2, 8)}`,
      );
      const playerName = sanitizeStr(body.playerName, 64, 'Player');

      const room = activeRooms.get(roomId);
      if (!room) {
        return c.json({ error: 'Room not found' }, 404);
      }

      if (!mayActAs(room, playerId, roomToken(c, body))) return c.json(DENIED, 403);
      if (isRoomFull(room, playerId)) return c.json(ROOM_FULL, 409);
      const playerToken = seatPlayer(room, playerId, playerName);

      return c.json({
        success: true,
        roomId,
        playerId,
        playerToken,
        players: Array.from(room.players.values()),
        state: room.state,
      });
    });

    // Leave room
    app.post('/api/relay/rooms/:roomId/leave', async (c) => {
      const roomId = c.req.param('roomId');
      const body = await readBody(c);

      const playerId = sanitizeStr(body.playerId, 64, '');

      const room = activeRooms.get(roomId);
      if (room && room.players.has(playerId)) {
        if (!mayActAs(room, playerId, roomToken(c, body))) return c.json(DENIED, 403);
        room.players.delete(playerId);
        room.playerTokens.delete(playerId);
        room.updatedAt = Date.now();
      }

      return c.json({ success: true });
    });

    // Sync state
    app.post('/api/relay/rooms/:roomId/state', async (c) => {
      const roomId = c.req.param('roomId');
      const body = await readBody(c);
      const room = activeRooms.get(roomId);
      if (!room) {
        return c.json({ error: 'Room not found' }, 404);
      }
      if (!isHost(room, roomToken(c, body))) return c.json(DENIED, 403);
      if (isStateTooLarge(body.state)) return c.json(STATE_TOO_LARGE, 413);

      if (body.state !== undefined) {
        room.state = body.state;
        room.updatedAt = Date.now();
      }

      return c.json({
        success: true,
        state: room.state,
        players: Array.from(room.players.values()),
      });
    });
  },
};
