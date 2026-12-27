/**
 * Copy of `items` ordered by score, highest first. Does not mutate the input;
 * ties keep their input order (stable sort).
 */
export function sortByScoreDesc<T>(items: readonly T[], getScore: (item: T) => number): T[] {
  return [...items].sort((a, b) => getScore(b) - getScore(a));
}

/**
 * `sortByScoreDesc` with places in competition ranking (1, 1, 3): equal scores share the place.
 */
export function rankByScoreDesc<T>(
  items: readonly T[],
  getScore: (item: T) => number,
): { item: T; rank: number }[] {
  const scores = items.map(getScore);
  return sortByScoreDesc(items, getScore).map((item) => ({
    item,
    rank: 1 + scores.filter((score) => score > getScore(item)).length,
  }));
}
