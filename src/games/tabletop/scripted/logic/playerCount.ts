import type { TFunction } from 'i18next';

/** "This game needs … players.": a range, or the exact number when only one fits (Skat). */
export const playersNeeded = (
  t: TFunction,
  { minPlayers, maxPlayers }: { minPlayers: number; maxPlayers: number },
): string =>
  minPlayers === maxPlayers
    ? t('games.tabletop.scripted.setup.playersExact', { count: minPlayers })
    : t('games.tabletop.scripted.setup.players', { min: minPlayers, max: maxPlayers });
