/**
 * First visible character of a name, upper-cased, for initials avatars. Takes a full code point
 * (emoji and other surrogate pairs stay intact); empty or missing names give `fallback`.
 */
export const initialOf = (name: string | null | undefined, fallback = '?'): string => {
  const first = Array.from((name ?? '').trim())[0];
  return first ? first.toLocaleUpperCase() : fallback;
};
