// @vitest-environment happy-dom
/** #2701: the cards a holder keeps in its pile still show on the phone. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TargetSelectionDialog } from './TargetSelectionDialog';
import { useDynamicControllerState } from '../../hooks/useDynamicControllerState';
import { table, wid } from '../../logic/__tests__/routineFixture';
import { tabletopReducer } from '../../logic/tabletopReducer';
import type { HolderWidget } from '../../logic/types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      opts?.count === undefined ? key : `${key}:${opts.count}`,
  }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The discard holder with its pile (p) after the hand card `c` was played on it. */
const played = (faceUp: boolean) => {
  const start = table([
    wid('discard', { type: 'holder', dropTarget: true, childIds: [], hasPileChild: true }),
    wid('pile', { type: 'deck', cardIds: ['p'], isPile: true, faceUp }),
    wid('p', { type: 'card', inPile: true, pileId: 'pile' }),
    wid('hand', { type: 'holder', isHand: true, ownerSeat: 0, childIds: ['c'] }),
    wid('c', { type: 'card', faceUp: true }),
  ]);
  return tabletopReducer(start, {
    type: 'SNAP_TO_HOLDER',
    payload: { widgetId: 'c', holderId: 'discard' },
  }).game;
};

function TopCard({ faceUp }: { faceUp: boolean }) {
  return <>{useDynamicControllerState(played(faceUp), 0).topDiscardCard?.id ?? 'none'}</>;
}

describe('a holder with a pile on the phone', () => {
  it('shows the card on top of a face-up pile, never one of a face-down pile', () => {
    expect(renderToStaticMarkup(<TopCard faceUp />)).toBe('c');
    expect(renderToStaticMarkup(<TopCard faceUp={false} />)).toBe('none');
  });

  it('counts the cards of the pile in the target list', () => {
    const { widgets } = played(true);
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() =>
      root.render(
        <TargetSelectionDialog
          open
          targets={[widgets.discard as HolderWidget]}
          widgets={widgets}
          onSelectTarget={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(document.body.textContent).toContain('games.tabletop.target_card_count:2');
    act(() => root.unmount());
  });
});
