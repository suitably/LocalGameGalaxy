// @vitest-environment happy-dom
/** What the screen says when the turn is played on another phone, in plain words (#2448). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { MenuItem } from '../../context/headerLayoutContextCore';
import { localeT } from '../../lib/testing/localeT';
import { StoryHeaderTitle } from './components/StoryHeaderTitle';
import { WaitingForStoryTurnView } from './components/WaitingForStoryTurnView';
import { useStoryHeader } from './hooks/useStoryHeader';
import { DEFAULT_MODIFIER_SETTINGS } from './logic/modifiers';
import type { StoryGameRecord } from './types';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
  setHomeAction: () => {},
  setCustomHeaderTitle: () => {},
}));
const translation = vi.hoisted(() => ({ t: (key: string) => key, i18n: { language: 'de' } }));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => translation,
}));

const game: StoryGameRecord = {
  id: 'g',
  name: 'Our story',
  type: 'local',
  status: 'writing',
  turnNumber: 2,
  createdAt: '',
  updatedAt: '',
  players: ['Anna', 'Ben'].map((name) => ({ id: name, name })),
  currentPlayerIndex: 1,
  options: { language: 'en', modifiers: DEFAULT_MODIFIER_SETTINGS },
};
const noop = () => {};

/** The page and the header menu while it is Ben's turn. */
function show(lang: 'de' | 'en', isCurrentTurnLocal: boolean, story = game) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  translation.t = localeT(lang);
  const Story = () => {
    useStoryHeader({
      game: story,
      isCurrentTurnLocal,
      onExit: noop,
      onOpenReader: noop,
      onOpenEdit: noop,
      onOpenHelp: noop,
      onOpenShare: noop,
      onToggleLocalRemote: noop,
    });
    return (
      <>
        <StoryHeaderTitle game={story} isCurrentTurnLocal={isCurrentTurnLocal} />
        <WaitingForStoryTurnView game={story} onClaimPlayer={noop} />
      </>
    );
  };
  const page = document.createElement('div');
  const root = createRoot(page);
  act(() => root.render(<Story />));
  const shown = {
    text: page.textContent,
    menu: (header.items as MenuItem[]).map((item) => item.label),
  };
  act(() => root.unmount());
  vi.unstubAllGlobals();
  return shown;
}

it('names the player who writes on another device, in one sentence', () => {
  const german = show('de', false).text;
  expect(german).toContain('Ben (Anderes Gerät)');
  expect(german).toContain('Warten auf Ben …');
  expect(german).toContain('Ben schreibt am eigenen Gerät.');
  const english = show('en', false).text;
  expect(english).toContain('Ben (Another device)');
  expect(english).toContain('Waiting for Ben…');
  expect(english).toContain('Ben is writing on their own device.');
});

it('says in the menu whose turn moves where', () => {
  expect(show('de', true).menu).toContain('Ben spielt am eigenen Handy');
  expect(show('de', false).menu).toContain('Hier als Ben spielen');
  expect(show('en', true).menu).toContain('Ben plays on their own phone');
  expect(show('en', false).menu).toContain('Play here as Ben');
});

it('does not offer to hand the turn over on the phone that joined through the link', () => {
  const seat = { deviceId: 'bens-phone', updatedAt: '', joinedAt: '2026-12-31T06:00:00.000Z' };
  const joined = { ...game, players: [game.players[0], { ...game.players[1], seat }] };
  expect(show('en', true, joined).menu).not.toContain('Ben plays on their own phone');
  expect(show('en', false, joined).menu).toContain('Play here as Ben');
});
