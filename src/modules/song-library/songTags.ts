/**
 * The values of a song header that may name several, separated by commas (`#LANGUAGE:English, French`,
 * `#GENRE:Rock, Pop`): trimmed, each once, in the order of the header. Not for the edition, whose
 * name may contain a comma.
 */
export const songTags = (value: string | null | undefined): string[] => [
  ...new Set((value ?? '').split(',').flatMap((part) => part.trim() || [])),
];
