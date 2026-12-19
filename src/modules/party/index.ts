/**
 * Party room engine: room state and roster logic, the MQTT mailbox, the hooks every room game
 * uses to follow the lobby, and the shared in-game widgets. The lobby screen itself lives in
 * `src/features/party`.
 */
export {
  universalPartyManager,
  type PartyGameType,
  type PartyRoomState,
} from './logic/universalPartyManager';
export { partyMailbox } from './logic/partyMailbox';
export { getOrCreatePlayerName, savePlayerName } from './logic/playerName';
export { isSpectatorPlayer, seatOf } from './logic/partyRoster';
export {
  buildInviteRoute,
  buildPartyShareUrl,
  getGameRoute,
  resolveLobbyEntry,
  resolvePendingLaunch,
} from './logic/partyRoutes';
export { shouldFollowIntoGame, visitedGameAt } from './logic/lobbyReturn';
export { HELP_GAME_KEY, mayHelp, withHelp, type HelpEvent } from './logic/partyHelp';
export { MARKER_ATTRIBUTE, markerSelector } from './logic/roomMarkers';
export { useFollowPartyLobby } from './hooks/useFollowPartyLobby';
export { usePartyRoomPlayers, type RoomPlayer } from './hooks/usePartyRoomPlayers';
export { useRoomMarkers } from './hooks/useRoomMarkers';
export { InvitePlayersButton } from './components/InvitePlayersButton';
export { PartyHelpNotice } from './components/PartyHelpNotice';
export { PartyRoomConnecting, PartyRoomScoreboard } from './components/PartyRoomScoreboard';
export { PartySheetPicker } from './components/PartySheetPicker';
