// @vitest-environment happy-dom
/** #2272: "Refresh" ends with the list of the finished scan. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { companionRequest } from '../../../../lib/companion/companionHttp';
import { CompanionRequestError } from '../../../../lib/companion/companionRequest';
import { useTabletopGames } from '../useTabletopGames';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../../../lib/companion/companionHttp', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  companionRequest: vi.fn(),
}));
vi.mock('../../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  companionConnection: () => ({ url: 'http://server', token: 'token' }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** A server from before #2272: it answers a refresh at once and finds the games a second later. */
const server = {
  disk: [] as string[],
  found: [] as string[],
  /** The list the app got last. */
  listed: [] as string[],
  scanning: false,
  scan() {
    const read = [...this.disk];
    this.scanning = true;
    setTimeout(() => {
      this.found = read;
      this.scanning = false;
    }, 1_000);
  },
};

let games: ReturnType<typeof useTabletopGames>;
let root: Root;
function Host() {
  const result = useTabletopGames();
  useEffect(() => {
    games = result;
  });
  return null;
}
const names = () => games.games.map((g) => g.id);
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(async () => {
  vi.useFakeTimers();
  Object.assign(server, { disk: ['old'], found: ['old'], scanning: false });
  vi.mocked(companionRequest).mockImplementation(async (path) => {
    if (path === '/api/tabletop/status') return { scanning: server.scanning } as never;
    if (path === '/api/tabletop/games') {
      server.listed = server.found;
      return server.found.map((id) => ({ id, name: id })) as never;
    }
    if (server.scanning) throw new CompanionRequestError(409, 'Scan already in progress');
    server.scan();
    return {} as never;
  });
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Host />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

it('shows a game copied to the server before the refresh', async () => {
  server.disk.push('new');
  act(() => void games.refresh());
  await advance(500);
  // the list stays usable meanwhile
  expect(games).toMatchObject({ refreshing: true, loading: false });
  expect(names()).toEqual(['old']);
  await advance(3_000);
  expect(names()).toEqual(['old', 'new']);
  expect(games).toMatchObject({ refreshing: false, loading: false });
});

it('ends two refreshes at the same time with the new list', async () => {
  server.disk.push('new');
  const seen: string[][] = [];
  act(() => {
    for (let i = 0; i < 2; i += 1) void games.refresh().then(() => seen.push(server.listed));
  });
  // in small steps: `act` shows a change only at its end
  for (let ms = 0; ms < 6_000; ms += 250) await advance(250);
  expect(seen).toEqual([
    ['old', 'new'],
    ['old', 'new'],
  ]);
  expect(names()).toEqual(['old', 'new']);
  expect(games.refreshing).toBe(false);
});

it('asks nothing more once the dialog is gone', async () => {
  act(() => void games.refresh());
  await advance(100);
  act(() => root.render(null));
  const asked = vi.mocked(companionRequest).mock.calls.length;
  await advance(5_000);
  expect(vi.mocked(companionRequest).mock.calls.length).toBe(asked);
});
