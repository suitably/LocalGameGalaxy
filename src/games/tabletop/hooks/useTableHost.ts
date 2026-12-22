/**
 * Which device runs the free table of a room, following the party's host [ID: HOOK-TABLETOP-HOST]
 *
 * The page opens with the role of its URL. When the room's host changes, the `TableMirrorPeer`
 * moves the table (ADR-0015); this hook loads it into the page, and rewrites the URL so the views
 * and a reload follow the new role. A new host without the table waits (`PartyGameWait`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { universalPartyManager, useGameArrived, useStartsGame } from '../../../modules/party';
import { getRoomTransport, retainRoomPeer } from '../../../modules/room-game';
import { deviceSealKeys } from '../../../modules/room-game/sealed';
import { TableMirrorPeer } from '../logic/tableMirrorPeer';
import { rolePageQuery } from '../logic/tabletopRoute';
import type { TabletopAction } from '../logic/tabletopReducer';
import type { TabletopGameDefinition } from '../logic/types';

const HELLO_RETRY_MS = 2000;

interface Options {
  roomId: string | null;
  gameId: string;
  /** The role the URL names. */
  routeIsHost: boolean;
  game: TabletopGameDefinition;
  /** The page's own load of the game has finished. */
  ready: boolean;
  dispatch: Dispatch<TabletopAction>;
  /** The table of the host before arrived in the page. */
  onTable: () => void;
  /** Deals the game from the beginning, as its host. */
  dealFresh: () => Promise<void>;
}

/**
 * `isHost`: whether this device runs the table now; outside a room, what the URL says.
 * `tooLarge`: a backup is chosen, but the table is too large to be copied to it.
 */
export function useTableHost(options: Options): { isHost: boolean; tooLarge: boolean } {
  const { roomId, gameId, routeIsHost, game, ready } = options;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const myId = universalPartyManager.getMyPlayerId();
  // A host that got the room during this game waits for the table instead of dealing a new one.
  const starts = useStartsGame(roomId ?? '', routeIsHost);
  const [openedAsHost] = useState(starts);

  const peer = useMemo(() => {
    if (!roomId) return null;
    const channel = `tabletop-mirror_${roomId}`;
    return retainRoomPeer(
      `${channel}|${myId}|${gameId}`,
      roomId,
      () =>
        new TableMirrorPeer({
          transport: getRoomTransport(roomId),
          channel,
          playerId: myId,
          isHost: openedAsHost,
          keyPair: deviceSealKeys(myId),
        }),
    );
  }, [roomId, gameId, myId, openedAsHost]);

  // A kept peer with a table is newer than what the page loads: not the host until it is adopted.
  const [hosting, setHosting] = useState(() =>
    peer ? openedAsHost && peer.isHost && !peer.table : routeIsHost,
  );
  const hostingRef = useRef(hosting);
  const dealing = useRef(false);
  const loaded = useRef(0);
  const [tooLarge, setTooLarge] = useState(false);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const apply = useCallback((next: boolean) => {
    hostingRef.current = next;
    setHosting(next);
  }, []);

  const follow = useCallback(() => {
    if (!peer) return;
    setTooLarge(peer.tooLarge);
    if (!peer.isHost) return apply(false);
    const { ready, game, dispatch, onTable, dealFresh } = latest.current;
    // A host page loads a table again only when the peer took one over from another device.
    if (!ready || (hostingRef.current && peer.adopted === loaded.current)) return;
    const table = peer.table;
    if (!table) {
      // Started again: the old table is gone for everyone.
      if (dealing.current) return;
      dealing.current = true;
      void dealFresh()
        .then(() => apply(peer.isHost))
        .finally(() => (dealing.current = false));
      return;
    }
    loaded.current = peer.adopted;
    if (table !== game) {
      dispatch({
        type: 'LOAD_GAME',
        payload: { ...table, assetFiles: table.assetFiles ?? game.assetFiles },
      });
      onTable();
    }
    apply(true);
  }, [peer, apply]);

  useEffect(() => {
    if (!peer) return;
    peer.listen(follow);
    peer.start();
    const timer = setInterval(() => {
      if (peer.needsHello) peer.hello();
    }, HELLO_RETRY_MS);
    // A kept peer goes on without this page (`releaseRoomPeers` ends it).
    return () => {
      clearInterval(timer);
      peer.listen(() => {});
    };
  }, [peer, follow]);

  // Once the page has loaded, outside the effect: following sets state.
  useEffect(() => {
    if (ready) queueMicrotask(follow);
  }, [ready, follow]);

  useEffect(() => {
    if (hosting && ready) peer?.setTable(game);
  }, [peer, hosting, ready, game]);

  useGameArrived(roomId ?? '', Boolean(roomId) && hosting);

  useEffect(() => {
    if (!peer || !roomId || !ready || hosting !== peer.isHost || hosting === routeIsHost) return;
    const me = universalPartyManager.getRoomState()?.players.find((p) => p.id === myId);
    navigate({ search: rolePageQuery(searchParams, hosting, me) }, { replace: true });
  }, [peer, roomId, ready, hosting, routeIsHost, myId, searchParams, navigate]);

  return { isHost: roomId ? hosting : routeIsHost, tooLarge };
}
