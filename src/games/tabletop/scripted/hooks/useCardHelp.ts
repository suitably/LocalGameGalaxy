/**
 * Help in a room card game [ID: HOOK-TABLETOP-SCRIPT-HELP]
 *
 * The helped player names one person on their own device; that person's device then also gets the
 * helped hand (sealed for it) and may move for that seat. Which hand is on screen is local.
 */
import { useMemo, useState } from 'react';
import { useHelpAnnouncer } from '../../../../modules/party';
import { allowedFromPacket } from '../logic/sealedViews';
import type { ScriptMove } from '../logic/scriptTypes';
import type { useRoomSession } from './useRoomSession';

export function useCardHelp(roomId: string, session: ReturnType<typeof useRoomSession>) {
  const { room, packet, dispatch, seat, helped } = session;
  const myId = room.myId;
  const [dialogOpen, setDialogOpen] = useState(false);
  /** `undefined`: the default (own hand; a device without a seat shows whom it helps). */
  const [chosen, setChosen] = useState<string | null>();
  const announce = useHelpAnnouncer(roomId, myId);

  const nameOf = (id: string) =>
    packet?.players.find((p) => p.id === id)?.name ??
    room.members.find((p) => p.id === id)?.name ??
    '';
  const helpedIds = Object.keys(helped);
  const fallback = seat === null ? (helpedIds[0] ?? null) : null;
  const wanted = chosen === undefined ? fallback : chosen;
  const helpedId = wanted !== null && helped[wanted]?.view ? wanted : null;
  const shownPacket = helpedId ? helped[helpedId] : packet;
  const allowed = useMemo(
    () => (shownPacket ? allowedFromPacket(shownPacket) : () => false),
    [shownPacket],
  );
  const shownSeat = helpedId ? (packet?.players.findIndex((p) => p.id === helpedId) ?? null) : seat;

  const move = (next: ScriptMove) => {
    if (helpedId) announce(helpedId);
    // A table without a seat acts for seat 0 where the script lets anyone (next round).
    dispatch({ type: 'MOVE', seat: shownSeat ?? 0, move: next });
  };
  const helper = packet?.helpers?.[myId] ?? null;

  return {
    dialogOpen,
    openDialog: () => setDialogOpen(true),
    closeDialog: () => setDialogOpen(false),
    helperId: helper?.id ?? null,
    helperName: helper?.name ?? null,
    grant: (id: string | null) =>
      dispatch({ type: 'HELP', playerId: myId, helper: id ? { id, name: nameOf(id) } : null }),
    helped: helpedIds.map((id) => ({
      id,
      name: nameOf(id),
      active:
        helped[id].view?.active.includes(packet?.players.findIndex((p) => p.id === id) ?? -1) ??
        false,
    })),
    helpedId,
    show: setChosen,
    move,
    shown: {
      seat: shownSeat,
      view: shownPacket?.view ?? null,
      step: shownPacket?.step ?? 0,
      allowed,
    },
  };
}

export type CardHelp = ReturnType<typeof useCardHelp>;
