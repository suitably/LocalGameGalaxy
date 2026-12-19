/**
 * Formats a timestamp, ISO string or Date as a date in the given locale (pass the app language,
 * `i18n.language`, not the browser locale). Invalid input yields an empty string.
 */
export const formatDate = (
  input: number | string | Date,
  locale: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, options);
};
