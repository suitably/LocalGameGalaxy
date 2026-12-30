import React, { useEffect, useRef, useState } from 'react';
import { Typography } from '@mui/material';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import PostAddRoundedIcon from '@mui/icons-material/PostAddRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import { useTranslation } from 'react-i18next';
import { useHeaderLayout } from '../../../../context/headerLayoutContextCore';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { GameHelpDialog } from '../../../../components/common/GameHelp';
import { howToPlayItem } from '../../../../components/common/howToPlayItem';

interface CardGameHeaderProps {
  /** Round indicator, e.g. "Runde 3". The game name lives in GlobalHeader only. */
  roundLabel: string;
  /** Asks, then goes to the setup. */
  onNewGame: () => void;
  onRestart: () => void;
  onHistory?: () => void;
  onUndo?: () => void;
}

/**
 * Round indicator for all card trackers. Undo, history, restart, new game and the rules live in the
 * GlobalHeader: undo stays visible on phones, the others collapse into the overflow menu. The
 * header's own button leaves the page, the sheet stays saved. Restart asks for confirmation first.
 */
export const CardGameHeader: React.FC<CardGameHeaderProps> = ({
  roundLabel,
  onNewGame,
  onRestart,
  onHistory,
  onUndo,
}) => {
  const { t } = useTranslation();
  const { setMenuItems } = useHeaderLayout();
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // The header context keeps menu items while their labels are unchanged, so actions read
  // the latest callbacks through a ref instead of capturing them.
  const callbacks = useRef({ onNewGame, onRestart, onHistory, onUndo });
  useEffect(() => {
    callbacks.current = { onNewGame, onRestart, onHistory, onUndo };
  });

  const canUndo = Boolean(onUndo);
  const canShowHistory = Boolean(onHistory);

  useEffect(() => {
    setMenuItems([
      {
        label: t('games.cards.undo'),
        icon: <UndoRoundedIcon />,
        action: () => callbacks.current.onUndo?.(),
        disabled: !canUndo,
        showAlways: true,
      },
      {
        label: t('games.cards.round_history'),
        icon: <HistoryRoundedIcon />,
        action: () => callbacks.current.onHistory?.(),
        disabled: !canShowHistory,
      },
      {
        label: t('games.cards.restart'),
        icon: <ReplayRoundedIcon />,
        action: () => setConfirmRestart(true),
      },
      {
        label: t('games.cards.new_game'),
        icon: <PostAddRoundedIcon />,
        action: () => callbacks.current.onNewGame(),
      },
      howToPlayItem(t, () => setHelpOpen(true)),
    ]);
  }, [t, setMenuItems, canUndo, canShowHistory]);

  useEffect(() => () => setMenuItems([]), [setMenuItems]);

  return (
    <>
      <Typography
        variant="h6"
        component="h2"
        align="center"
        sx={{ fontVariantNumeric: 'tabular-nums', mb: 2 }}
      >
        {roundLabel}
      </Typography>
      <GameHelpDialog
        i18nKey="games.cards.help"
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
      />
      <ConfirmDialog
        open={confirmRestart}
        title={t('games.cards.restart_title')}
        message={t('games.cards.restart_message')}
        confirmText={t('games.cards.restart')}
        confirmColor="error"
        onConfirm={() => {
          setConfirmRestart(false);
          callbacks.current.onRestart();
        }}
        onCancel={() => setConfirmRestart(false)}
      />
    </>
  );
};
