// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storage } from '../../../../lib/storage';
import { emptySession, sessionReducer } from '../logic/session';
import { loadSession, saveSession } from '../logic/sessionStore';
import { LocalScriptedGame } from './LocalScriptedGame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let restart: (() => void) | undefined;
vi.mock('../hooks/useScriptedHeader', () => ({
  useScriptedHeader: (options: { onRestart?: () => void }) => {
    restart = options.onRestart;
    return null;
  },
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const roomMatch = sessionReducer(emptySession('skat'), {
  type: 'START',
  scriptId: 'skat',
  seed: 42,
  players: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
});
let unmount = () => {};

async function open() {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  await act(async () =>
    root.render(
      <MemoryRouter>
        <LocalScriptedGame scriptId="skat" />
      </MemoryRouter>,
    ),
  );
  return host;
}

const start = async (host: HTMLElement) => {
  const button = [...host.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('setup.start'),
  );
  await act(async () => button!.click());
};

beforeEach(() => storage.clear());
afterEach(() => unmount());

it('opening, starting and ending a one-device match leaves the room match alone (#1295)', async () => {
  saveSession('ROOM1', roomMatch);
  const host = await open();
  expect(loadSession('skat', 'ROOM1')).toEqual(roomMatch);

  await start(host);
  expect(loadSession('skat', 'local').game).not.toBeNull();
  expect(loadSession('skat', 'ROOM1')).toEqual(roomMatch);

  await act(async () => restart!());
  expect(loadSession('skat', 'local').game).toBeNull();
  expect(loadSession('skat', 'ROOM1')).toEqual(roomMatch);
});

it('a one-device match survives a room match that is played and ended', async () => {
  await start(await open());
  const local = loadSession('skat', 'local');
  saveSession('ROOM1', roomMatch);
  saveSession('ROOM1', emptySession('skat'));
  unmount();

  const host = await open();
  expect(host.textContent).not.toContain('setup.start');
  expect(loadSession('skat', 'local')).toEqual(local);
});
