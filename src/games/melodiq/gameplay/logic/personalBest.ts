/** True when the new score beats every earlier score of this singer and song (a tie is no record). */
export function isPersonalBest(
  newScore: number,
  earlierScores: readonly { score: number }[],
): boolean {
  return earlierScores.every((s) => newScore > s.score);
}
