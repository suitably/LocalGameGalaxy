/**
 * Party room engine: room state and roster logic, the MQTT mailbox, the hooks every room game
 * uses to follow the lobby, and the shared in-game widgets. The lobby screen itself lives in
 * `src/features/party`. The room-game hooks (`usePartyRoomGame`, `useSealedPartyGame`) and `RoomMarkers`
 * reach the header through `context/headerLayoutContextCore` (a declared layer exception).
 */
export {
  universalPartyManager,
  type PartyGameType,
  type PartyPlayer,
  type PartyRoomState,
} from './logic/universalPartyManager';
export { partyDeviceKeys } from './logic/partyDeviceKeys';
export { partyMailbox } from './logic/partyMailbox';
export { getOrCreatePlayerName, isGeneratedPlayerName, savePlayerName } from './logic/playerName';
export { isSpectatorPlayer, playerColor, seatOf } from './logic/partyRoster';
export {
  buildInviteRoute,
  buildPartyShareUrl,
  findGameRoute,
  getGameRoute,
  resolveLobbyEntry,
  resolvePendingLaunch,
  type PendingLaunch,
} from './logic/partyRoutes';
export { chosenGameOf, withChosenGame } from './logic/chosenGame';
export { shouldFollowIntoGame, visitedGameAt } from './logic/lobbyReturn';
export { hostedRoomOf, openRoomForGame } from './logic/openRoom';
export { usePartyRoomHealth } from './hooks/usePartyRoomHealth';
export { useFollowPartyLobby } from './hooks/useFollowPartyLobby';
export { useHostSeat } from './hooks/useHostSeat';
export { useGameArrived, useStartsGame } from './hooks/useInheritedGame';
export { useOwnDeviceCode } from './hooks/useDeviceCode';
export { useInvitePlayers } from './hooks/useInvitePlayers';
export { usePartyRoomPlayers, type RoomPlayer } from './hooks/usePartyRoomPlayers';
export { usePartyRoomGame } from './hooks/usePartyRoomGame';
export { useSealedPartyGame } from './hooks/useSealedPartyGame';
export { useHelpAnnouncer } from './hooks/useHelpAnnouncer';
export { InvitePlayersButton } from './components/InvitePlayersButton';
export { RoomMarkers } from './components/RoomMarkers';
export { PartyHelpNotice } from './components/PartyHelpNotice';
export { PartyRoomScoreboard } from './components/PartyRoomScoreboard';
export { PartyDeviceNotice } from './components/PartyDeviceNotice';
export { PartyGameWait } from './components/PartyGameWait';
export { SkipAwayPlayers } from './components/SkipAwayPlayers';
export { PartyRoomConnecting, PartyRoomNotices } from './components/PartyRoomStatus';
export { PartySheetPicker } from './components/PartySheetPicker';
export { PartyDicePicker } from './components/PartyDicePicker';
export { loadOwnDice } from './logic/ownDice';
export { usePartyQrGuest, usePartyQrHost, usePartyQrRelay } from './hooks/usePartyQrJoin';
export { usePartyDirectGuest, usePartyDirectHost } from './hooks/usePartyDirectJoin';
export { expectsPartyStar } from './logic/partyDirectLinks';
export { inviteUrlFor } from './logic/inviteUrl';
export type { ScanResult } from './logic/partyQrLinks';
export { standbyHosts } from './logic/hostHandover';
export { chosenStandbyId } from './logic/hostJoin';
export { usePlayedTonight } from './hooks/usePlayedTonight';
export { useLibraryOffer, useOwnShare } from './hooks/useLibraryOffer';
export { recordPlayedSong, recordPlayedTabletop } from './logic/playedTonightCollect';
export { hasPairedServer, libraryActionOf, ownSongIds } from './logic/playedTonightAcquire';
export { startPlayedDownload } from './logic/playedTonightDownloads';
export { usePlayedDownloads } from './hooks/usePlayedDownloads';
export type { PlayedSong, PlayedTabletopGame } from './logic/playedTonight';
export * from './hooks/useOnPlayerReturn';
export type { SealedKeep } from './logic/sealedGameKeep';
