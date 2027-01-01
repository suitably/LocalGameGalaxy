import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { Deck } from '../logic/types';

/** What the screens call a playlist, also one that came without a name. */
export function useDeckName() {
  const { t } = useTranslation();
  return useCallback(
    ({ name, id }: Deck) => name ?? t('games.tunetrace.playlists.unnamed', { id }),
    [t],
  );
}
