import { expect, it } from 'vitest';
import { deviceCode } from './deviceCode';

const key = (c: string) => `${c.repeat(43)}.${c.repeat(43)}`;

it('is the same for everyone, and another one for another key, player or room', async () => {
  const code = await deviceCode('R', 'ben', key('b'));
  expect(code).toMatch(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){2}$/);
  // Keys that begin alike do not look alike.
  const others = [
    deviceCode('R', 'ben', `${key('b').slice(0, -1)}c`),
    deviceCode('R', 'anna', key('b')),
    deviceCode('S', 'ben', key('b')),
  ];
  expect(new Set([code, ...(await Promise.all(others))]).size).toBe(4);
});
