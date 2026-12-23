/**
 * Shows the party page, or a part of it, in happy-dom for tests. The test file mocks `mqtt` and
 * `react-i18next` itself; buttons and texts are found by their translation key.
 */
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, MemoryRouter, useLocation } from 'react-router-dom';
import { TitleProvider } from '../../../context/TitleContext';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { universalPartyManager } from '../../../modules/party';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** This device's own room, and an invitation to another one. */
export const ROOM = 'MYROOM';
export const ROOM_KEY = 'k'.repeat(43);
export const INVITED = `#/party?room=OTHER1&key=${ROOM_KEY}`;

/** Where the router is now. */
export const seen = { path: '', hash: '' };
let root: Root;

const Path = () => {
  const { pathname, search, hash } = useLocation();
  useEffect(() => void Object.assign(seen, { path: pathname + search, hash }));
  return null;
};

/** `browser`: with the address bar, which the lobby reads the invite from. */
export const show = (
  page: React.ReactNode,
  query = '',
  router: 'memory' | 'browser' = 'memory',
) => {
  window.history.replaceState(null, '', `/party${query}`);
  const content = [
    createElement(TitleProvider, { key: 'page', children: page }),
    createElement(Path, { key: 'path' }),
  ];
  act(() =>
    root.render(
      router === 'browser'
        ? createElement(BrowserRouter, null, content)
        : createElement(MemoryRouter, { initialEntries: [`/party${query}`] }, content),
    ),
  );
};

export const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent) === name,
  );
export const click = (name: string) => act(() => button(name)!.click());
export const text = () => document.body.textContent ?? '';

export const dialogField = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
export const type = (value: string) =>
  act(() => {
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    set!.call(dialogField(), value);
    dialogField().dispatchEvent(new Event('input', { bubbles: true }));
  });

/** Somebody else is in the roster, as after their join. */
export const joins = (id: string) =>
  act(() => {
    const state = universalPartyManager.getRoomState()!;
    const guest = { ...state.players[0], id, name: id, isHost: false };
    universalPartyManager.publishPartyState({
      ...state,
      players: [...state.players, guest],
      updatedAt: Date.now(),
    });
  });

export function openPage() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
}
/** What is stored stays, as after closing a tab. */
export const closePage = () => act(() => root.unmount());

/** A device whose name the app made up. */
export function startDevice() {
  storage.set(STORAGE_KEYS.HOST_ROOM_CODE, ROOM);
  storage.set(STORAGE_KEYS.PARTY_PLAYER_NAME, 'Penguin 22');
  storage.remove(STORAGE_KEYS.PARTY_NAME_ASKED);
  openPage();
}
/** The test file clears the storages after it. */
export function endDevice() {
  closePage();
  universalPartyManager.leaveParty(ROOM);
  universalPartyManager.leaveParty('OTHER1');
  document.body.innerHTML = '';
}
