/** As `closedNetwork.test.tsx`, for Node's own `fetch`, and the failure a test gets. */
import { expect, it } from 'vitest';
import { takeRefused } from './closedNetwork';

it('asks with the fetch of Node', async () => {
  const error = await fetch('http://localhost:3000/api').catch((e: Error) => e);
  const [refused] = takeRefused();
  expect(refused).toMatch(/^"asks with the fetch of Node" tried to open localhost:3000; /);
  expect((error as Error).cause).toMatchObject({ message: refused });
});

// The code under test swallows the error; the check after the test does not.
it.fails('fails though nobody looks at the answer', async () => {
  await fetch('https://games.nexumia.de/api/turn').catch(() => {});
});
