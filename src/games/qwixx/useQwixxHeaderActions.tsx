import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import CasinoIcon from '@mui/icons-material/CasinoRounded';
import CasinoOutlinedIcon from '@mui/icons-material/CasinoOutlined';
import { invitePlayersItem, newGameItem, playersItem } from '../../components/common/headerItems';
import { howToPlayItem } from '../../components/common/howToPlayItem';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';

interface QwixxHeaderActionsOptions {
  showDice: boolean;
  onToggleDice: () => void;
  onNewGame: () => void;
  onPlayers: () => void;
  /** Opens the party lobby with Qwixx preselected. */
  onInvite?: () => void;
  onRules: () => void;
}

/** Dice toggle and new game live in the global header, so the sheet keeps the vertical space. */
export const useQwixxHeaderActions = ({
  showDice,
  onToggleDice,
  onNewGame,
  onPlayers,
  onInvite,
  onRules,
}: QwixxHeaderActionsOptions): void => {
  const { t } = useTranslation();
  const { setMenuItems } = useHeaderLayout();

  useEffect(() => {
    setMenuItems([
      {
        label: showDice ? t('games.qwixx.hide_dice') : t('games.qwixx.show_dice'),
        icon: showDice ? <CasinoIcon /> : <CasinoOutlinedIcon />,
        action: onToggleDice,
        showAlways: true,
      },
      playersItem(t, onPlayers),
      ...(onInvite ? [invitePlayersItem(t, onInvite)] : []),
      // Not `showAlways`: a phone has room for two, the dice and the rules.
      newGameItem(t('games.qwixx.new_game'), onNewGame),
      howToPlayItem(t, onRules, { showAlways: true }),
    ]);
  }, [t, setMenuItems, showDice, onToggleDice, onNewGame, onPlayers, onInvite, onRules]);

  useEffect(() => () => setMenuItems([]), [setMenuItems]);
};
