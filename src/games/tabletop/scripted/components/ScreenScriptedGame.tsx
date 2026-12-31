/**
 * The public table of a scripted room game for a TV [ID: COMP-TABLETOP-SCRIPT-SCREEN]
 *
 * Opened by URL (`role=screen`), not a party member and without a seat: it shows the table
 * the host publishes (no hands) and can never move.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useWakeLock } from '../../../../hooks/useWakeLock';
import { TvThemeProvider } from '../../../../components/common/TvThemeProvider';
import { useScreenSession } from '../hooks/useScreenSession';
import { helperNamesBySeat } from '../logic/sealedViews';
import { CardTable } from './CardTable';
import { LoadingState } from '../../../../components/common/LoadingState';

const never = () => false;
const noMove = () => {};

export const ScreenScriptedGame: React.FC<{ scriptId: string; roomId: string }> = ({
  scriptId,
  roomId,
}) => {
  const { t } = useTranslation();
  useWakeLock(true);
  const { packet, synced } = useScreenSession(scriptId, roomId);
  return (
    <TvThemeProvider>
      {!synced || !packet || !packet.view ? (
        <LoadingState
          label={t(
            synced
              ? 'games.tabletop.scripted.setup.waitingForHost'
              : 'games.tabletop.scripted.connecting',
          )}
        />
      ) : (
        <CardTable
          view={packet.view}
          names={packet.players.map((p) => p.name)}
          helperNames={helperNamesBySeat(packet.players, packet.helpers)}
          viewer={null}
          step={packet.step}
          allowed={never}
          onMove={noMove}
          tableHint={t('games.tabletop.scripted.tableHint')}
        />
      )}
    </TvThemeProvider>
  );
};
