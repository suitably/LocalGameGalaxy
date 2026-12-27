/**
 * The one place that builds and names a throw [ID: GAME-DARTS-THROW]
 */
import type { DartThrow, ThrowMultiplier, ThrowValue } from './dartsTypes';

/**
 * A throw with `score === value * multiplier`. A miss counts once, and the bull (25) has a
 * single and a double ring (the bullseye) but no triple.
 */
export function makeThrow(value: ThrowValue, multiplier: ThrowMultiplier): DartThrow {
  const ring = value === 0 || (value === 25 && multiplier === 3) ? 1 : multiplier;
  return { value, multiplier: ring, score: value * ring };
}

/** `17`, `D17`, `T17`; the two bull rings have names of their own. */
export function throwLabel(
  { value, multiplier }: DartThrow,
  names: { bull: string; bullseye: string },
): string {
  if (value === 25) return multiplier === 2 ? names.bullseye : names.bull;
  return `${multiplier === 2 ? 'D' : multiplier === 3 ? 'T' : ''}${value}`;
}
