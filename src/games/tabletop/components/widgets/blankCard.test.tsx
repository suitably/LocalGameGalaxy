// @vitest-environment happy-dom
/** #2440: an imported card without label and text is shown blank and named in the app language. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { validateAndSanitizeGame } from '../../logic/gameValidator';
import { parsePcioFile } from '../../logic/pcioParser';
import type { CardWidget } from '../../logic/types';
import { HandCardItem } from '../controller/HandCardItem';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const page = document.createElement('div');
document.body.append(page);
const root = createRoot(page);
afterEach(() => act(() => root.render(null)));

const nothing = () => {};
const show = (card: unknown) =>
  act(async () =>
    root.render(
      <HandCardItem
        card={card as CardWidget}
        onSelect={nothing}
        onFlick={nothing}
        onSwiping={nothing}
      />,
    ),
  );

it('an imported card without a label', async () => {
  const file = JSON.stringify({ widgets: { c1: { type: 'card', x: 1, y: 1 } } });
  await show((await parsePcioFile(file)).widgets.c1);
  expect(page.querySelector('[aria-label="games.tabletop.cardFront"]')).not.toBeNull();
  expect(page.textContent).toBe('');
});

it.each([{ type: 'text', value: '' }, { type: 'text' }])(
  'a card whose text was cleared in the editor: %o',
  async (frontContent) => {
    const card = { id: 'c1', type: 'card', faceUp: true, frontContent };
    await show(validateAndSanitizeGame({ name: 'G', widgets: { c1: card } }).widgets.c1);
    expect(page.querySelector('[aria-label="games.tabletop.cardFront"]')).not.toBeNull();
  },
);
