import { useTranslation } from 'react-i18next';
import {
  useDiceGameHeaderActions,
  type DiceGameHeaderActionsOptions,
} from '../../components/common/useDiceGameHeaderActions';

/** Dice toggle, undo, players and restart live in the global header. */
export const useKniffelHeaderActions = (options: DiceGameHeaderActionsOptions): void => {
  const { t } = useTranslation();
  useDiceGameHeaderActions(options, {
    showDice: t('games.kniffel.show_dice'),
    hideDice: t('games.kniffel.hide_dice'),
    undo: t('games.kniffel.undo_tooltip'),
    newGame: t('games.kniffel.new_game'),
  });
};
