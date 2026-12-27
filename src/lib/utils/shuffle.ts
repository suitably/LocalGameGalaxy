/**
 * Returns a shuffled copy of an array (Fisher–Yates); the input is not changed.
 * @param array The array to copy and shuffle.
 * @returns The shuffled copy.
 */
export function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
