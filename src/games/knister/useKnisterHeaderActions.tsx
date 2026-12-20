import { useTranslation } from 'react-i18next';
import {
  useDiceGameHeaderActions,
  type DiceGameHeaderActionsOptions,
} from '../../components/common/useDiceGameHeaderActions';

/** Dice toggle, undo, score guide, players and restart live in the global header. */
export const useKnisterHeaderActions = (options: DiceGameHeaderActionsOptions): void => {
  const { t } = useTranslation();
  useDiceGameHeaderActions(options, {
    showDice: t('games.knister.show_dice'),
    hideDice: t('games.knister.hide_dice'),
    undo: t('games.knister.undo_tooltip'),
    newGame: t('games.knister.new_game'),
  });
};
