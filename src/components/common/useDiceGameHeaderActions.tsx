import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import CasinoIcon from '@mui/icons-material/CasinoRounded';
import CasinoOutlinedIcon from '@mui/icons-material/CasinoOutlined';
import UndoIcon from '@mui/icons-material/UndoRounded';
import { useHeaderLayout, type MenuItem } from '../../context/headerLayoutContextCore';
import { invitePlayersItem, newGameItem, playersItem } from './headerItems';

export interface DiceGameHeaderActionsOptions {
  showDice: boolean;
  canUndo: boolean;
  onToggleDice: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  onPlayers: () => void;
  /** Local game only: opens the party lobby with this game preselected. */
  onInvite?: () => void;
  /** The rules of the game (`howToPlayItem`). */
  help: MenuItem;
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
    help,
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
      playersItem(t, onPlayers),
      ...(onInvite ? [invitePlayersItem(t, onInvite)] : []),
      newGameItem(newGame, onNewGame, { showAlways: true }),
      help,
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
    help,
    showLabel,
    hideDice,
    undo,
    newGame,
  ]);

  useEffect(() => () => setMenuItems([]), [setMenuItems]);
};
