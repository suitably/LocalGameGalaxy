/**
 * Adds what a host used to "played tonight" [ID: MOD-PARTY-PLAYED-COLLECT]
 *
 * Songs and tabletop games of the own server are read from its raw answers: they carry the
 * download source and Workshop id, and their media paths are relative, so no access token of
 * this device can end up in a recipe.
 */
import { companionRequest } from '../../../lib/companion/companionHttp';
import { songRecipe, tabletopRecipe, type SongInput, type TabletopInput } from './playedTonight';
import { hasPairedServer } from './playedTonightAcquire';
import { followPlayedRoom } from './playedTonightRoom';
import { universalPartyManager } from './universalPartyManager';

export interface SungSong {
  id: string;
  title: string;
  artist: string;
  /** `server`: the song comes from the own companion server. */
  source?: 'server' | 'local' | 'device';
}

export interface OpenedTabletopGame {
  id: string;
  /** Where the table got the game from; only device and server games are worth sharing. */
  origin: 'device' | 'server';
  name: string;
  author?: string;
  updatedAt?: number;
}

const stamp = () => ({ addedAt: Date.now(), addedBy: universalPartyManager.getMyPlayerId() });

/** A server song as `GET /api/songs/:id` answers it, reduced to what a recipe needs. */
export function songInputFrom(song: SungSong, raw: unknown): SongInput {
  const server = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<SongInput>;
  return {
    title: song.title,
    artist: song.artist,
    video: typeof server.video === 'string' ? server.video : null,
    karaoke: server.karaoke !== false,
    source: server.source ?? null,
  };
}

export async function recordPlayedSong(roomId: string, song: SungSong): Promise<void> {
  if (!song.title.trim()) return;
  const room = followPlayedRoom(roomId);
  const added = stamp();
  let raw: unknown = null;
  if (song.source === 'server' && hasPairedServer()) {
    raw = await companionRequest<unknown>(`/api/songs/${encodeURIComponent(song.id)}`).catch(
      () => null,
    );
  }
  room.add(songRecipe(songInputFrom(song, raw), added));
}

async function workshopIdOf(id: string): Promise<string | null> {
  try {
    const data = await companionRequest<{ rawJson: string }>(
      `/api/tabletop/games/${encodeURIComponent(id)}/raw`,
    );
    const { workshopId } = JSON.parse(data.rawJson) as TabletopInput;
    return typeof workshopId === 'string' ? workshopId : null;
  } catch {
    return null;
  }
}

export async function recordPlayedTabletop(
  roomId: string,
  game: OpenedTabletopGame,
): Promise<void> {
  const room = followPlayedRoom(roomId);
  const added = stamp();
  const workshopId = game.origin === 'server' ? await workshopIdOf(game.id) : null;
  room.add(tabletopRecipe({ ...game, workshopId }, added));
}
