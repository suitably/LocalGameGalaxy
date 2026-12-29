import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DartsPhoneScoreboard } from './components/DartsPhoneScoreboard';
import { DartsScoreboard } from './components/DartsScoreboard';
import { DartsInput } from './components/DartsInput';
import { useDartsGame } from './useDartsGame';
import { DartsGameSetupDialog } from './components/DartsGameSetupDialog';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { usePageTitle } from '../../context/titleContextCore';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { useEffect } from 'react';
import { useState } from 'react';
import InfoIcon from '@mui/icons-material/InfoRounded';
import TuneIcon from '@mui/icons-material/TuneRounded';
import RestartAltIcon from '@mui/icons-material/RestartAltRounded';
import { SAFE_BOTTOM } from '../../lib/safeArea';
import { useIsPhone, useIsShortLandscape } from '../../hooks/useBreakpoint';
import { useWakeLock } from '../../hooks/useWakeLock';

export function DartsGame() {
  const { t } = useTranslation();
  usePageTitle(t('games.darts.title'));
  const { setMenuItems } = useHeaderLayout();
  const gameState = useDartsGame();
  useWakeLock(gameState.result.status === 'running');
  // Phone held sideways: scoreboard left, input pad right, so both stay visible.
  const sideBySide = useIsShortLandscape();
  const uprightPhone = useIsPhone() && !sideBySide;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  useEffect(() => {
    setMenuItems([
      {
        label: t('games.darts.restart_title'),
        icon: <RestartAltIcon />,
        action: () => setConfirmRestartOpen(true),
      },
      {
        label: t('games.darts.game_setup'),
        icon: <TuneIcon />,
        action: () => setSettingsOpen(true),
      },
      {
        label: t('games.darts.help.title'),
        icon: <InfoIcon />,
        action: () => setHelpOpen(true),
      },
    ]);
    return () => setMenuItems([]);
  }, [t, setMenuItems]);

  return (
    <Box
      sx={{
        height: '100%',
        // The only scroll container: the input bar sticks to the bottom while the
        // scoreboard grows with the player list.
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
      }}
    >
      <Box sx={{ flex: 1, display: 'flex', flexDirection: sideBySide ? 'row' : 'column' }}>
        <Box
          sx={{
            flex: 1,
            minHeight: sideBySide ? 0 : uprightPhone ? 'auto' : '30dvh',
            minWidth: 0,
            ...(sideBySide && { overflowY: 'auto' }),
          }}
        >
          {uprightPhone ? (
            <DartsPhoneScoreboard state={gameState} />
          ) : (
            <DartsScoreboard state={gameState} compact={sideBySide} />
          )}
        </Box>

        <Box
          sx={{
            ...(sideBySide
              ? {
                  // Takes its share of narrow screens, so the scoreboard keeps room.
                  width: 'clamp(312px, 52%, 460px)',
                  minWidth: 312,
                  overflowY: 'auto',
                  borderLeft: 1,
                }
              : { position: 'sticky', bottom: 0, zIndex: 11, borderTop: 1 }),
            flexShrink: sideBySide ? 1 : 0,
            borderColor: 'divider',
            bgcolor: 'background.paper',
            pb: SAFE_BOTTOM,
          }}
        >
          <DartsInput state={gameState} compact={sideBySide} />
        </Box>
      </Box>

      <DartsGameSetupDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        state={gameState}
      />

      <GameHelpDialog
        i18nKey="games.darts.help"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />

      <ConfirmDialog
        open={confirmRestartOpen}
        title={t('games.darts.restart_title')}
        message={t('games.darts.restart_desc')}
        onConfirm={() => {
          gameState.resetGame();
          setConfirmRestartOpen(false);
        }}
        onCancel={() => setConfirmRestartOpen(false)}
      />
    </Box>
  );
}
