import { expect, it } from 'vitest';
import { jumpTarget } from './jump';

it('jumps within the song', () => {
  expect(jumpTarget(30, 10, 200, 0)).toBe(40);
  expect(jumpTarget(30, -10, 200, 0)).toBe(20);
});

it('stops at the start', () => {
  expect(jumpTarget(4, -10, 200, 0)).toBe(0);
});

it('leaves the last seconds to hear and never jumps back on the way forward', () => {
  expect(jumpTarget(195, 10, 200, 0)).toBe(198);
  expect(jumpTarget(199, 10, 200, 0)).toBe(199);
});

it('does not know the end before the video has loaded', () => {
  expect(jumpTarget(0, 10, 0, 0)).toBe(10);
});

it('stays in the clip, or in the song when that is shorter', () => {
  expect(jumpTarget(8, 10, 200, 15)).toBe(13);
  expect(jumpTarget(8, 10, 12, 15)).toBe(10);
});
