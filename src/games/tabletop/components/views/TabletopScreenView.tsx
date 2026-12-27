/**
 * Read-only table for a TV (`role=screen`) [ID: COMP-TABLETOP-SCREEN]
 *
 * Opened by URL on a TV browser while the host plays on a phone. It follows the host's state as
 * a seatless spectator (only public, redacted hands), and the editor gets a dispatch that drops
 * everything but the end of a card flight, so nothing on the screen can change the table or
 * diverge from the host.
 */
import React, { useCallback } from 'react';
import { Box } from '@mui/material';
import { TvThemeProvider } from '../../../../components/common/TvThemeProvider';
import { useWakeLock } from '../../../../hooks/useWakeLock';
import type { TabletopAction, TabletopGameState } from '../../logic/tabletopReducer';
import { TabletopEditor } from '../editor/TabletopEditor';
import { TableGameMenu } from './TableGameMenu';
import type { TableOrigin } from '../../logic/gameSource';

interface TabletopScreenViewProps {
  state: TabletopGameState;
  /** The device's own reducer dispatch; only finished card flights reach it. */
  dispatch: React.Dispatch<TabletopAction>;
  origin: TableOrigin | null;
}

export const TabletopScreenView: React.FC<TabletopScreenViewProps> = ({
  state,
  dispatch,
  origin,
}) => {
  useWakeLock(true);
  const finishFlights = useCallback(
    (action: TabletopAction) => {
      if (action.type === 'FINISH_ANIMATION') dispatch(action);
    },
    [dispatch],
  );
  return (
    <TvThemeProvider>
      <Box position="relative" width="100%" height="100%">
        <TableGameMenu game={state.game} origin={origin} />
        <TabletopEditor state={state} dispatch={finishFlights} isTvMode />
      </Box>
    </TvThemeProvider>
  );
};
