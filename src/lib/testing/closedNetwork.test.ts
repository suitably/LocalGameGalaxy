/** Tests reach no real server (#2610). */
// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import i18n, { hasTexts } from '../i18n';
import { allowLocalPort, takeRefused } from './closedNetwork';

const { createServer } = globalThis.process.getBuiltinModule('node:http');

/** What the test "asks …" would fail with. */
const refusal = (test: string, target: string) =>
  `"${test}" tried to open ${target}; mock fetch or the module that asks`;

it('starts the texts before the first test, without a request', () => {
  expect(i18n.isInitialized).toBe(true);
  expect(hasTexts()).toBe(true);
  expect(takeRefused()).toEqual([]);
});

it('asks the page address', async () => {
  await expect(fetch('/api/room-listener')).rejects.toThrow();
  expect(takeRefused()).toEqual([refusal('asks the page address', 'localhost:3000')]);
});

it('asks the live site', async () => {
  await expect(fetch('https://games.nexumia.de/api/turn', { mode: 'no-cors' })).rejects.toThrow();
  expect(takeRefused()).toEqual([refusal('asks the live site', 'games.nexumia.de:443')]);
});

it('reaches a server of its own on an allowed port', async () => {
  const server = createServer((_, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.end('here');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  allowLocalPort(port);
  const answer = await fetch(`http://127.0.0.1:${port}/`);
  expect(await answer.text()).toBe('here');
  server.close();
  expect(takeRefused()).toEqual([]);
});
