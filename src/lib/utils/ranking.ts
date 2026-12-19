/**
 * Copy of `items` ordered by score, highest first. Does not mutate the input;
 * ties keep their input order (stable sort).
 */
export function sortByScoreDesc<T>(items: readonly T[], getScore: (item: T) => number): T[] {
  return [...items].sort((a, b) => getScore(b) - getScore(a));
}
