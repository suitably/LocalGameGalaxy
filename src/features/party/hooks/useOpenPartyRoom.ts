/**
 * The party room this device is in, for the way back from the hub [ID: HOOK-OPEN-PARTY-ROOM]
 */
import { useEffect, useState } from 'react';
import { universalPartyManager } from '../../../modules/party';

export interface OpenPartyRoom {
  roomId: string;
  /** Name of a Stammtisch. */
  name?: string;
  /** Players in the room; of a Stammtisch only the members who are here. */
  players: number;
}

function openRoom(): OpenPartyRoom | null {
  const state = universalPartyManager.getRoomState();
  const myId = universalPartyManager.getMyPlayerId();
  // Taken out of the room by its host: nothing to go back to.
  if (!state?.players.some((p) => p.id === myId)) return null;
  const { roomId, stammtisch, players } = state;
  const here = stammtisch ? players.filter((p) => universalPartyManager.isPresent(p.id)) : players;
  return { roomId, name: stammtisch, players: here.length };
}

export function useOpenPartyRoom(): OpenPartyRoom | null {
  const [room, setRoom] = useState(openRoom);
  useEffect(() => universalPartyManager.onPartyUpdate(() => setRoom(openRoom())), []);
  return room;
}

/**
 * The same without React state, for code on the app start path that loads this module later: the
 * party modules bring the MQTT client with them (#1445).
 */
export function watchOpenPartyRoom(listener: (room: OpenPartyRoom | null) => void): () => void {
  listener(openRoom());
  return universalPartyManager.onPartyUpdate(() => listener(openRoom()));
}
