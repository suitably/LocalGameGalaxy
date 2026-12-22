import i18n from './i18n';

/** Localized default player name ("Player 1" / "Spieler 1"); safe before translations have loaded. */
export const defaultPlayerName = (no: number): string => {
  const de = (i18n.resolvedLanguage ?? i18n.language ?? 'en').startsWith('de');
  return i18n.t('common.defaultPlayerName', {
    no,
    defaultValue: de ? `Spieler ${no}` : `Player ${no}`,
  });
};

/** Whether a name is a default one in either app language, so nobody typed it in. */
export const isDefaultPlayerName = (name: string): boolean =>
  /^(player|spieler) \d+$/i.test(name.trim());

export const defaultPlayerNames = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => defaultPlayerName(i + 1));
