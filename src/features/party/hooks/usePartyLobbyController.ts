/**
 * State and actions of the party lobby [ID: HOOK-PARTY-LOBBY-CONTROLLER]
 *
 * Seed of the controller planned in #359: the lobby component only renders what this returns.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  universalPartyManager,
  type PartyRoomState,
  type PartyGameType,
  getOrCreatePlayerName,
  savePlayerName,
  isSpectatorPlayer,
  seatOf,
  buildPartyShareUrl,
  findGameRoute as resolveFindGameRoute,
  getGameRoute as resolveGameRoute,
  resolveLobbyEntry,
  resolvePendingLaunch,
  type PendingLaunch,
  shouldFollowIntoGame,
  visitedGameAt,
} from '../../../modules/party';
import { captureInviteKey, ensureRoomKey, getRoomKey } from '../../../modules/sync/roomKeys';
import { partyMinPlayers } from '../../../lib/catalog/views';
import { isAloneInRoom, otherPlayerNames, seatedCount } from '../logic/lobbyPlayers';
import { useAnnounceChosenGame } from './useAnnounceChosenGame';
import { useStammtisch } from './useStammtisch';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';
import { companionConnection } from '../../../lib/companion/companionSettings';
import { inviteOrigin } from '../../../lib/inviteOrigin';

export function usePartyLobbyController(initialRoomId?: string) {
  const navigate = useNavigate();

  const [playerName, setPlayerName] = useState<string>(() => getOrCreatePlayerName());

  // Which room to open is decided purely here; joining/creating happens in the effect below.
  // An invite link's key (fragment) is stored before the room is joined (ADR 0009).
  const [entry] = useState(() => {
    captureInviteKey();
    return resolveLobbyEntry(initialRoomId);
  });
  // A game picked before the lobby opened (Spieltisch, a game's invite button): only the host
  // applies it — on create, or when re-opening its own room — and starts it once everybody joined.
  const [pendingLaunch, setPendingLaunch] = useState(() =>
    entry.kind === 'create' || universalPartyManager.isHost(entry.roomId)
      ? resolvePendingLaunch()
      : null,
  );
  const [roomId] = useState<string>(() => {
    if (entry.kind === 'join') return entry.roomId;
    const created = universalPartyManager.getSavedHostRoomCode();
    ensureRoomKey(created, 'session'); // so the first share link already carries it
    return created;
  });

  useEffect(() => {
    if (entry.kind === 'create') {
      universalPartyManager.createParty(playerName, roomId);
    }
    // Runs once on mount: later name/room changes go through their own handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [roomState, setRoomState] = useState<PartyRoomState | null>(() =>
    universalPartyManager.getRoomState(),
  );
  // Came here from a running game (#657): stay in the lobby until the host starts another one.
  const [visitedAt] = useState(() => visitedGameAt(universalPartyManager.getRoomState(), roomId));
  const { copied, copy } = useCopyToClipboard();
  // `null`: not chosen by hand, then the code is open while the host is alone.
  const [qrChoice, setQrChoice] = useState<boolean | null>(null);

  // Edit My Name Dialog State
  const [editNameOpen, setEditNameOpen] = useState<boolean>(false);
  const [editNameInput, setEditNameInput] = useState<string>(playerName);

  /** The own server; null without one. */
  const serverUrl = companionConnection()?.url ?? null;

  /** The game to start once the host agreed that the running one ends (#1581). */
  const [replacement, setReplacement] = useState<PendingLaunch | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  // The host took this device out of the room; it stays out until the player joins again.
  const [removed, setRemoved] = useState<boolean>(false);

  const gameRouteParams = (gameType: PartyGameType | null, tabletopGameId?: string | null) => {
    const myId = universalPartyManager.getMyPlayerId();
    return {
      gameType,
      tabletopGameId,
      roomId,
      isHost: universalPartyManager.isHost(roomId),
      seat: seatOf(roomState?.players ?? [], myId),
      spectator: isSpectatorPlayer(roomState?.players ?? [], myId),
    };
  };
  const getGameRoute = (gameType: PartyGameType | null, tabletopGameId?: string | null) =>
    resolveGameRoute(gameRouteParams(gameType, tabletopGameId));
  /** Route of the game, or null when the room has no known game (nothing to go back to). */
  const findGameRoute = (gameType: PartyGameType | null, tabletopGameId?: string | null) =>
    resolveFindGameRoute(gameRouteParams(gameType, tabletopGameId));

  useEffect(() => {
    if (removed) return;
    universalPartyManager.subscribeToParty(roomId);
    if (!universalPartyManager.isHost(roomId)) {
      universalPartyManager.joinParty(roomId, playerName);
    }

    const unsubscribe = universalPartyManager.onPartyUpdate((updated) => {
      const myId = universalPartyManager.getMyPlayerId();
      if (updated.left?.[myId] && !updated.players.some((p) => p.id === myId)) {
        universalPartyManager.leaveParty(roomId);
        setRemoved(true);
        return;
      }
      setRoomState(updated);
      const myPlayer = updated.players.find((p) => p.id === myId);
      if (myPlayer && myPlayer.name !== playerName) {
        setPlayerName(myPlayer.name);
        savePlayerName(myPlayer.name);
      }

      if (
        updated.activeGame &&
        !universalPartyManager.isHost(roomId) &&
        shouldFollowIntoGame(visitedAt, updated)
      ) {
        // Route from the updated roster: the seat is the slot the host assigned.
        navigate(
          resolveGameRoute({
            gameType: updated.activeGame,
            tabletopGameId: updated.tabletopGameId,
            roomId,
            isHost: false,
            seat: seatOf(updated.players, myId),
            spectator: isSpectatorPlayer(updated.players, myId),
          }),
        );
      }
    });

    return () => {
      unsubscribe();
    };
  }, [roomId, playerName, navigate, removed, visitedAt]);

  const leaveParty = () => {
    universalPartyManager.leaveParty(roomId);
    navigate('/');
  };

  const removePlayer = (playerId: string) => {
    const updated = universalPartyManager.removeFromParty(roomId, playerId);
    if (updated) setRoomState(updated);
  };

  const saveName = (name: string) => {
    if (!name.trim()) return;
    const updated = universalPartyManager.updatePlayerName(roomId, name.trim());
    const myPlayer = updated.players.find((p) => p.id === universalPartyManager.getMyPlayerId());
    if (myPlayer) {
      setPlayerName(myPlayer.name);
      savePlayerName(myPlayer.name);
    }
    setRoomState(updated);
  };

  const handleSaveName = () => {
    if (!editNameInput.trim()) return;
    saveName(editNameInput);
    setEditNameOpen(false);
  };

  const setWatching = (spectator: boolean) => {
    const updated = universalPartyManager.setSpectator(roomId, spectator);
    if (updated) setRoomState(updated);
  };

  /** Lets the others in the room play for this device's player (`logic/partyHelp.ts`). */
  const setAcceptHelp = (on: boolean) => {
    const updated = universalPartyManager.setHelpers(roomId, on ? 'all' : null);
    if (updated) setRoomState(updated);
  };

  const buildShareUrl = () =>
    buildPartyShareUrl({
      origin: inviteOrigin(),
      pathname: window.location.pathname,
      roomId,
      roomKey: getRoomKey(roomId),
      relayUrl: serverUrl,
    });

  /** `url`: the share URL with the connection data the lobby card knows (ADR-0014). */
  const handleCopyLink = (url: string = buildShareUrl()) => {
    void copy(url);
  };

  const handleLaunchGame = (gameType: PartyGameType, tabletopGameId?: string) => {
    universalPartyManager.launchGame(roomId, gameType, tabletopGameId);
    navigate(getGameRoute(gameType, tabletopGameId));
  };

  /** Starts the game; asks first while another one runs, because that one ends for everybody. */
  const startGame = (game: PendingLaunch) => {
    if (roomState?.status === 'in_game') {
      setReplacement(game);
      return;
    }
    setPendingLaunch(null);
    handleLaunchGame(game.gameType, game.gameId);
  };

  const confirmReplacement = () => {
    if (!replacement) return;
    setReplacement(null);
    setPendingLaunch(null);
    handleLaunchGame(replacement.gameType, replacement.gameId);
  };

  /** Starts the picked game, or keeps it as the chosen one until enough players are here. */
  const handlePickGame = (gameType: PartyGameType, gameId?: string) => {
    if (seated < partyMinPlayers(gameType, gameId)) setPendingLaunch({ gameType, gameId });
    else startGame({ gameType, gameId });
  };

  const startPendingGame = () => {
    if (pendingLaunch && !missesPlayers) startGame(pendingLaunch);
  };

  const handleReturnToLobby = () => {
    universalPartyManager.returnToLobby(roomId);
  };

  const shareUrl = buildShareUrl();
  const players = roomState?.players || [];
  const amIHost = universalPartyManager.isHost(roomId);
  const stammtisch = useStammtisch(roomId, roomState);
  useAnnounceChosenGame(roomId, roomState, amIHost, pendingLaunch);
  const alone = isAloneInRoom(players, stammtisch);
  const showQr = qrChoice ?? (amIHost && alone);
  // Opened by its code or a link without the key: this device can neither read nor be read here.
  // Another tab of this browser needs no key, so somebody who is heard proves the opposite.
  const locked = !amIHost && !getRoomKey(roomId) && !stammtisch.othersHere;
  const seated = seatedCount(players, stammtisch.isAway);
  const minPlayers = pendingLaunch
    ? partyMinPlayers(pendingLaunch.gameType, pendingLaunch.gameId)
    : 1;
  const missesPlayers = seated < minPlayers;

  return {
    stammtisch,
    playerName,
    roomId,
    roomState,
    copied,
    alone,
    locked,
    showQr,
    setShowQr: (show: boolean) => setQrChoice(show),
    editNameOpen,
    setEditNameOpen,
    editNameInput,
    setEditNameInput,
    serverUrl,
    pickerOpen,
    setPickerOpen,
    getGameRoute,
    findGameRoute,
    saveName,
    handleSaveName,
    setWatching,
    setAcceptHelp,
    handleCopyLink,
    handlePickGame,
    handleReturnToLobby,
    shareUrl,
    players,
    amIHost,
    pendingLaunch,
    minPlayers,
    missesPlayers,
    seated,
    startPendingGame,
    otherNames: otherPlayerNames(players, universalPartyManager.getMyPlayerId(), stammtisch.isAway),
    asksToReplaceGame: replacement !== null,
    confirmReplacement,
    cancelReplacement: () => setReplacement(null),
    removed,
    rejoin: () => setRemoved(false),
    leaveParty,
    removePlayer,
  };
}

export type PartyLobbyController = ReturnType<typeof usePartyLobbyController>;
