import { expect, it } from 'vitest';
import { evenLight } from './evenLight';

const SIZE = 60;
/** A ground that gets brighter to the right, with a stroke in the middle of each half. */
function photo(stroke: number): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const x = i % SIZE;
    const isStroke = x === 15 || x === 45;
    pixels.fill(60 + 2 * x + (isStroke ? stroke : 0), 4 * i, 4 * i + 3);
  }
  return pixels;
}
const at = (pixels: Uint8ClampedArray, x: number) => pixels[4 * (30 * SIZE + x)];

it.each([
  ['lighter', 60],
  ['darker', -60],
])('evens the ground and keeps %s text apart from it', (_, stroke) => {
  const pixels = photo(stroke);
  expect(at(pixels, 50) - at(pixels, 10)).toBe(80);
  evenLight(pixels, SIZE, SIZE);
  expect(Math.abs(at(pixels, 47) - at(pixels, 13))).toBeLessThan(15);
  for (const x of [15, 45]) {
    expect(Math.sign(stroke) * (at(pixels, x) - at(pixels, x - 2))).toBeGreaterThan(50);
  }
  expect(pixels[3]).toBe(255);
});
