/** A random starting sentence; never `last` again while there is another one [ID: GARTIC-IDEAS] */
export function nextIdea(
  ideas: readonly string[],
  last: string,
  random: () => number = Math.random,
): string {
  const others = ideas.filter((idea) => idea !== last);
  const from = others.length > 0 ? others : ideas;
  return from[Math.floor(random() * from.length)] ?? '';
}
