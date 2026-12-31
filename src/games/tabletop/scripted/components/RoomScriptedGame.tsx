/**
 * A scripted card game in a party room [ID: COMP-TABLETOP-SCRIPT-ROOM]
 *
 * A device with a seat shows that player's hand and buttons; a device without one (the host as
 * table, spectators) shows the public table, made for casting to the TV.
 */
import React from 'react';
import { Box, Stack } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShowOnTvDialog } from '../../../../components/common/ShowOnTvDialog';
import { GameLayout } from '../../../../components/Layout/GameLayout';
import { useScreenFocus } from '../../../../components/Layout/useScreenFocus';
import { useWakeLock } from '../../../../hooks/useWakeLock';
import { TvThemeProvider } from '../../../../components/common/TvThemeProvider';
import {
  PartyDeviceNotice,
  PartyGameWait,
  PartyHelpNotice,
  PartyRoomConnecting,
  SkipAwayPlayers,
  useFollowPartyLobby,
} from '../../../../modules/party';
import { getRoomKey } from '../../../../modules/sync/roomKeys';
import { usePartyLobbyReturn } from '../../hooks/usePartyLobbyReturn';
import { newSeed } from '../../logic/rng';
import { buildScreenRoute } from '../../logic/tabletopRoute';
import { getScript } from '../logic/scriptRegistry';
import { useRoomSession } from '../hooks/useRoomSession';
import { useCardHelp } from '../hooks/useCardHelp';
import { helperNamesBySeat } from '../logic/sealedViews';
import { useScriptedHeader } from '../hooks/useScriptedHeader';
import { useTablePreset, useTableSettings } from '../hooks/useTableSettings';
import type { ScriptOptions } from '../logic/scriptTypes';
import { CardHelpBar } from './CardHelpBar';
import { CardHelpDialog } from './CardHelpDialog';
import { CardTable } from './CardTable';
import { RoomSetup } from './RoomSetup';

export const RoomScriptedGame: React.FC<{ scriptId: string; roomId: string }> = ({
  scriptId,
  roomId,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const script = getScript(scriptId)!;
  useWakeLock(true);
  useFollowPartyLobby(roomId);
  const { returnToLobby } = usePartyLobbyReturn(roomId);
  const session = useRoomSession(scriptId, roomId);
  const { room, packet, dispatch, synced, seat } = session;
  const help = useCardHelp(roomId, session);
  const view = packet?.view ?? null;
  const running = view !== null;
  useScreenFocus(running);
  const [tvOpen, setTvOpen] = React.useState(false);
  const [preset, setPreset] = useTablePreset(script);
  // The host's settings rule the table; a guest sees them read-only once a match runs.
  const changeOptions = (next: ScriptOptions) => {
    setPreset(next);
    if (running) dispatch({ type: 'OPTIONS', options: next });
  };
  const settings = useTableSettings({
    script,
    value: room.isHost ? (running ? (packet?.options ?? preset) : preset) : packet?.options,
    onChange: room.isHost ? changeOptions : undefined,
    running,
    shared: true,
  });
  const rules = useScriptedHeader({
    scriptId,
    // Guests visit the lobby while the game goes on; the host ends it for everyone.
    onBack: room.isHost ? returnToLobby : () => navigate(`/party?room=${roomId}`),
    onBackToLobby: room.isHost ? returnToLobby : undefined,
    onRestart: room.isHost && running ? () => dispatch({ type: 'END' }) : undefined,
    onOpenSettings: settings.open,
    onShowOnTv: room.isHost ? () => setTvOpen(true) : undefined,
    onOpenHelp: seat !== null && running ? help.openDialog : undefined,
  });
  const dialogs = (
    <>
      {rules}
      {settings.dialog}
      {room.isHost && (
        <ShowOnTvDialog
          open={tvOpen}
          onClose={() => setTvOpen(false)}
          screenRoute={buildScreenRoute(roomId, scriptId, getRoomKey(roomId))}
          mirrorSafe={seat === null && help.helpedId === null}
        />
      )}
      <CardHelpDialog
        open={help.dialogOpen}
        onClose={help.closeDialog}
        players={room.members.filter((p) => p.id !== room.myId)}
        helperId={help.helperId}
        onChoose={help.grant}
      />
    </>
  );

  if (!synced) {
    return (
      <>
        {dialogs}
        <GameLayout maxWidth="sm">
          <PartyRoomConnecting label={t('games.tabletop.scripted.connecting')} roomId={roomId} />
        </GameLayout>
      </>
    );
  }
  const header = (
    <>
      <PartyGameWait roomId={roomId} />
      <PartyDeviceNotice roomId={roomId} />
      <PartyHelpNotice roomId={roomId} myId={room.myId} players={room.members} />
      {dialogs}
    </>
  );
  if (!view || !packet) {
    return (
      <>
        {header}
        <RoomSetup
          script={script}
          roster={room.players}
          isHost={room.isHost}
          options={preset}
          onOptionsChange={setPreset}
          onStart={(players) =>
            dispatch({ type: 'START', scriptId, players, options: preset, seed: newSeed() })
          }
        />
      </>
    );
  }
  const table = (
    <CardTable
      key={help.shown.seat}
      view={help.shown.view ?? view}
      names={packet.players.map((p) => p.name)}
      helperNames={helperNamesBySeat(packet.players, packet.helpers)}
      viewer={help.shown.seat}
      step={help.shown.step}
      allowed={help.shown.allowed}
      onMove={help.move}
      tableHint={t('games.tabletop.scripted.tableHint')}
    />
  );
  return (
    <>
      {header}
      <Stack sx={{ height: '100%', minHeight: 0 }}>
        {room.isHost && (
          <SkipAwayPlayers
            roomId={roomId}
            players={view.active.map((s) => ({
              ...packet.players[s],
              helperId: packet.helpers?.[packet.players[s].id]?.id,
            }))}
            step={String(packet.step)}
            effect={scriptId === 'skat' || scriptId === 'cabo' ? scriptId : 'cards'}
            onSkip={(id) =>
              dispatch({ type: 'SKIP', seat: packet.players.findIndex((p) => p.id === id) })
            }
          />
        )}
        <CardHelpBar help={help} seated={seat !== null} />
        <Box sx={{ flex: 1, minHeight: 0 }}>
          {help.shown.seat === null ? <TvThemeProvider>{table}</TvThemeProvider> : table}
        </Box>
      </Stack>
    </>
  );
};
