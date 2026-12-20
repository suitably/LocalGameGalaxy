import i18n from './i18n';

/** Localized default player name ("Player 1" / "Spieler 1"); safe before translations have loaded. */
export const defaultPlayerName = (no: number): string => {
  const de = (i18n.resolvedLanguage ?? i18n.language ?? 'en').startsWith('de');
  return i18n.t('common.defaultPlayerName', {
    no,
    defaultValue: de ? `Spieler ${no}` : `Player ${no}`,
  });
};

export const defaultPlayerNames = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => defaultPlayerName(i + 1));
