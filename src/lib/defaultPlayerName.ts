import i18n from './i18n';

/** Whether the app speaks German; right even before the translations have loaded. */
export const isGermanUi = (): boolean =>
  String(i18n.resolvedLanguage ?? i18n.language ?? i18n.options?.lng ?? 'en').startsWith('de');

/** Localized default player name ("Player 1" / "Spieler 1"); safe before translations have loaded. */
export const defaultPlayerName = (no: number): string => {
  return i18n.t('common.defaultPlayerName', {
    no,
    defaultValue: isGermanUi() ? `Spieler ${no}` : `Player ${no}`,
  });
};

/** Whether a name is a default one in either app language, so nobody typed it in. */
export const isDefaultPlayerName = (name: string): boolean =>
  /^(player|spieler) \d+$/i.test(name.trim());

export const defaultPlayerNames = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => defaultPlayerName(i + 1));
