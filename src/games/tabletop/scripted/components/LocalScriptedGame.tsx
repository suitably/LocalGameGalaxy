/**
 * A scripted card game on one device, passed around [ID: COMP-TABLETOP-SCRIPT-LOCAL]
 *
 * The screen is covered whenever another player has to act, so nobody sees a hand that is
 * not theirs; the round result is public.
 */
import { defaultPlayerNames } from '../../../../lib/defaultPlayerName';
import React, { useEffect, useReducer, useState } from 'react';
import { Box, Button } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useScreenFocus } from '../../../../components/Layout/useScreenFocus';
import { STORAGE_KEYS } from '../../../../lib/storage';
import { pieceColorForSlot } from '../../../../lib/themeTokens';
import { HandoverCover } from '../../../../modules/pass-and-play';
import { PlayerManagerCard, useLobbyPlayers } from '../../../../modules/player-management';
import { newSeed } from '../../logic/rng';
import { getScript } from '../logic/scriptRegistry';
import { playersNeeded } from '../logic/playerCount';
import { moveAllowed, sessionReducer, sessionView } from '../logic/session';
import { LOCAL_SCOPE } from '../logic/savedSession';
import { loadSession, saveSession } from '../logic/sessionStore';
import { useScriptedHeader } from '../hooks/useScriptedHeader';
import { CardTable } from './CardTable';
import { ScriptOptionSwitches } from './ScriptOptionSwitches';
import { useTablePreset, useTableSettings } from '../hooks/useTableSettings';
import type { ScriptOptions } from '../logic/scriptTypes';

export const LocalScriptedGame: React.FC<{ scriptId: string }> = ({ scriptId }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const script = getScript(scriptId)!;
  const [state, dispatch] = useReducer(sessionReducer, scriptId, (id) =>
    loadSession(id, LOCAL_SCOPE),
  );
  useEffect(() => saveSession(LOCAL_SCOPE, state), [state]);

  const lobby = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.TABLETOP_CARD_PLAYERS,
    defaultPlayers: defaultPlayerNames(3),
    minPlayers: script.minPlayers,
    maxPlayers: script.maxPlayers,
  });
  const running = state.game !== null;
  useScreenFocus(running);
  const [options, setOptions] = useTablePreset(script);
  const changeOptions = (next: ScriptOptions) => {
    setOptions(next);
    if (running) dispatch({ type: 'OPTIONS', options: next });
  };
  const settings = useTableSettings({
    script,
    value: running ? (state.options ?? options) : options,
    onChange: changeOptions,
    running,
    shared: false,
  });
  const rules = useScriptedHeader({
    scriptId,
    onBack: () => navigate('/games/tabletop'),
    onRestart: running ? () => dispatch({ type: 'END' }) : undefined,
    onOpenSettings: settings.open,
  });

  const table = sessionView(state, null);
  const acting = table?.active[0] ?? null;
  const [viewer, setViewer] = useState(acting ?? 0);

  if (!table) {
    const count = lobby.players.length;
    return (
      <Box sx={{ width: '100%', maxWidth: 560, mx: 'auto', p: 2, overflowY: 'auto' }}>
        {rules}
        {settings.dialog}
        <PlayerManagerCard
          players={lobby.players}
          onAddPlayer={lobby.addPlayer}
          onRemovePlayer={lobby.removePlayer}
          onRenamePlayer={lobby.renamePlayer}
          minPlayers={script.minPlayers}
          maxPlayers={script.maxPlayers}
          description={playersNeeded(t, script)}
          sx={{ mb: 2 }}
        />
        <ScriptOptionSwitches script={script} value={options} onChange={setOptions} />
        <Button
          variant="contained"
          size="large"
          fullWidth
          startIcon={<PlayArrowIcon />}
          disabled={count < script.minPlayers || count > script.maxPlayers}
          onClick={() => {
            dispatch({
              type: 'START',
              scriptId,
              seed: newSeed(),
              options,
              players: lobby.players.map((p, i) => ({ id: `p${i}`, name: p.name })),
            });
            setViewer(-1);
          }}
        >
          {t('games.tabletop.scripted.setup.start')}
        </Button>
      </Box>
    );
  }

  const names = state.players.map((p) => p.name);
  const handover = state.players.map((p, i) => ({ ...p, color: pieceColorForSlot(i) }));
  const covered = acting !== null && acting !== viewer;
  const seat = Math.max(0, viewer);
  return (
    <>
      {rules}
      {settings.dialog}
      {covered ? (
        <HandoverCover
          player={handover[acting]}
          players={[handover[acting]]}
          onReveal={() => setViewer(acting)}
          onRetarget={() => {}}
          onCancel={() => navigate('/games/tabletop')}
        />
      ) : (
        <CardTable
          view={sessionView(state, seat)!}
          names={names}
          viewer={seat}
          step={state.step}
          allowed={(move) => moveAllowed(state, seat, move)}
          onMove={(move) => dispatch({ type: 'MOVE', seat, move })}
        />
      )}
    </>
  );
};
