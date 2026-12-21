import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import ReplayIcon from '@mui/icons-material/ReplayRounded';
import CasinoIcon from '@mui/icons-material/CasinoRounded';
import CasinoOutlinedIcon from '@mui/icons-material/CasinoOutlined';
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import UndoIcon from '@mui/icons-material/UndoRounded';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';

export interface DiceGameHeaderActionsOptions {
  showDice: boolean;
  canUndo: boolean;
  onToggleDice: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  onPlayers: () => void;
  /** Local game only: opens the party lobby with this game preselected. */
  onInvite?: () => void;
  /** Optional extra action (e.g. score guide), placed after undo. */
  extra?: { label: string; icon: ReactNode; action: () => void };
}

interface Labels {
  showDice: string;
  hideDice: string;
  undo: string;
  newGame: string;
}

/** Shared header actions of the local score-sheet dice games (Five Dice, Dice Grid). */
export const useDiceGameHeaderActions = (
  {
    showDice,
    canUndo,
    onToggleDice,
    onUndo,
    onNewGame,
    onPlayers,
    onInvite,
    extra,
  }: DiceGameHeaderActionsOptions,
  labels: Labels,
): void => {
  const { t } = useTranslation();
  const { setMenuItems } = useHeaderLayout();
  const { showDice: showLabel, hideDice, undo, newGame } = labels;

  useEffect(() => {
    setMenuItems([
      {
        label: showDice ? hideDice : showLabel,
        icon: showDice ? <CasinoIcon /> : <CasinoOutlinedIcon />,
        action: onToggleDice,
        showAlways: true,
      },
      {
        label: undo,
        icon: <UndoIcon />,
        action: onUndo,
        disabled: !canUndo,
        showAlways: true,
      },
      ...(extra ? [{ ...extra }] : []),
      {
        label: t('common.passAndPlay.players'),
        icon: <GroupRoundedIcon />,
        action: onPlayers,
      },
      ...(onInvite
        ? [{ label: t('party.invite_players'), icon: <GroupAddRoundedIcon />, action: onInvite }]
        : []),
      { label: newGame, icon: <ReplayIcon />, action: onNewGame, showAlways: true },
    ]);
  }, [
    t,
    setMenuItems,
    showDice,
    canUndo,
    onToggleDice,
    onUndo,
    onNewGame,
    onPlayers,
    onInvite,
    extra,
    showLabel,
    hideDice,
    undo,
    newGame,
  ]);

  useEffect(() => () => setMenuItems([]), [setMenuItems]);
};
