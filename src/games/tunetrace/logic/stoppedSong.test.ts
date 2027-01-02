import { expect, it } from 'vitest';
import { FROM_START, openAgain } from './stoppedSong';

it('goes on where the song stopped, as long as that gets it further', () => {
  const first = openAgain(FROM_START, 49.6);
  expect(first).toEqual({ start: 49, isResumed: true });
  expect(openAgain(first, 69)).toEqual({ start: 69, isResumed: true });
  expect(openAgain(first, 68.9)).toEqual(FROM_START);
});

it('tries once to go on, even right after the start', () => {
  const again = openAgain(FROM_START, 0.4);
  expect(again).toEqual({ start: 0, isResumed: true });
  expect(openAgain(again, 0.4)).toEqual(FROM_START);
});

it('counts what played, not where jumps went', () => {
  const again = openAgain(FROM_START, 49);
  expect(openAgain(again, 50, -20)).toEqual({ start: 50, isResumed: true });
  expect(openAgain(again, 80, 30)).toEqual(FROM_START);
});
