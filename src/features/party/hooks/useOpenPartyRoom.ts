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
  if (!state) return null;
  const { roomId, stammtisch, players } = state;
  const here = stammtisch ? players.filter((p) => universalPartyManager.isPresent(p.id)) : players;
  return { roomId, name: stammtisch, players: here.length };
}

export function useOpenPartyRoom(): OpenPartyRoom | null {
  const [room, setRoom] = useState(openRoom);
  useEffect(() => universalPartyManager.onPartyUpdate(() => setRoom(openRoom())), []);
  return room;
}
