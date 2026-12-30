// @vitest-environment happy-dom
/** Blind mode: nobody reads the story so far while it is being written (#1651). */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayoutProvider } from '../../context/LayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { StoryActiveView } from './components/StoryActiveView';
import { DEFAULT_MODIFIER_SETTINGS } from './logic/modifiers';
import type { StoryEntry, StoryGameRecord } from './types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => {
  const translation = { t: (key: string) => key, i18n: { language: 'en' } }; // the same `t` every time
  return { useTranslation: () => translation };
});
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const FIRST_TURN = 'The butler did it, and everybody in the house knew about that from the start';
const entry = { id: 'e1', turnNumber: 1, authorId: 'a', authorName: 'Ann', text: FIRST_TURN };
const entries = [{ ...entry, gameId: 'g', wordCount: 15, submittedAt: '' } as StoryEntry];

const story = (blind: boolean, status: StoryGameRecord['status'] = 'writing'): StoryGameRecord => ({
  id: 'g',
  type: 'local',
  status,
  turnNumber: 2,
  createdAt: '',
  updatedAt: '',
  players: ['Ann', 'Ben'].map((name) => ({ id: name[0].toLowerCase(), name })),
  currentPlayerIndex: 1,
  options: {
    language: 'en',
    modifiers: {
      ...DEFAULT_MODIFIER_SETTINGS,
      blindMode: { enabled: blind, visibleWordCount: 3 },
    },
  },
});

let root: Root;
let menu: string[];
let press: (label: string) => void;
const Menu = () => {
  const { menuItems } = useHeaderLayout();
  useEffect(() => {
    menu = menuItems.map((item) => item.label);
    press = (label) => menuItems.find((item) => item.label === label)!.action();
  });
  return null;
};
const noop = async () => {};

function show(game: StoryGameRecord, here: boolean, readerOpen = false) {
  act(() =>
    root.render(
      <TitleProvider>
        <LayoutProvider>
          <StoryActiveView
            game={game}
            entries={entries}
            gameLoading={false}
            readerOpen={readerOpen}
            setReaderOpen={noop}
            isCurrentTurnLocal={here}
            claimPlayer={noop}
            toggleCurrentTurn={noop}
            onExit={noop}
            onSubmitTurn={noop}
            onFinishStory={noop}
            shareSnapshot={noop}
          />
          <Menu />
        </LayoutProvider>
      </TitleProvider>,
    ),
  );
  return document.body.textContent;
}

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

it('offers no way to the story so far in blind mode, on this device or while waiting', () => {
  expect(show(story(true), true)).not.toContain('The butler');
  expect(menu).not.toContain('storyteller.readStory');
  expect(menu).toContain('storyteller.editStory');
  expect(show(story(true), false)).not.toContain('storyteller.readStorySoFar');
  expect(show(story(true), false, true)).not.toContain('The butler');
});

it('opens the whole blind story once it is finished', () => {
  expect(show(story(true, 'completed'), true, true)).toContain(FIRST_TURN);
  expect(menu).toContain('storyteller.readStory');
});

it('still offers the story so far without blind mode', () => {
  expect(show(story(false), false)).toContain('storyteller.readStorySoFar');
  expect(menu).toContain('storyteller.readStory');
  expect(show(story(false), false, true)).toContain(FIRST_TURN);
});

it('opens the rules while a story is running (#2361)', () => {
  show(story(false), true);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  act(() => press('common.how_to_play'));
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain('common.how_to_play');
});
