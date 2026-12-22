/** #956: "deal to everyone" from a phone, through the host's intent check and reducer. */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SurfaceContextMenu } from './SurfaceContextMenu';
import { acceptIntent } from '../../logic/syncProtocol';
import { prepareHostAction } from '../../logic/hostActions';
import { tabletopReducer, type TabletopAction } from '../../logic/tabletopReducer';
import type { HolderWidget, TabletopGameDefinition, TabletopWidget } from '../../logic/types';

const menu = vi.hoisted(() => ({
  onDeal: undefined as ((deckId: string, perHand: number) => void) | undefined,
}));
vi.mock('./WidgetContextMenu', () => ({
  WidgetContextMenu: (props: { onDeal?: (deckId: string, perHand: number) => void }) => {
    menu.onDeal = props.onDeal;
    return null;
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const base = { x: 0, y: 0, width: 80, height: 120, zIndex: 1 };
const hand = (seat: number) => ({
  ...base,
  id: `hand${seat}`,
  type: 'holder',
  isHand: true,
  ownerSeat: seat,
  childIds: [],
});
const cardIds = Array.from({ length: 12 }, (_, i) => `c${i}`);
const widgets = Object.fromEntries(
  [
    hand(0),
    hand(1),
    { ...base, id: 'deck', type: 'deck', cardIds },
    ...cardIds.map((id) => ({ ...base, id, type: 'card', inPile: true, pileId: 'deck' })),
  ].map((w) => [w.id, w as unknown as TabletopWidget]),
);
const game = {
  id: 'g',
  widgets,
  table: { width: 800, height: 600 },
} as unknown as TabletopGameDefinition;

describe('deal to everyone from a phone', () => {
  it('gives every hand its cards on the host', () => {
    const sent: TabletopAction[] = [];
    renderToStaticMarkup(
      <SurfaceContextMenu
        position={null}
        widgets={widgets}
        selectedIds={[]}
        onToggleSelect={() => {}}
        onClose={() => {}}
        dispatch={(a) => sent.push(a)}
        handHolderId="hand0"
      />,
    );
    menu.onDeal?.('deck', 5);

    let host = { game, flyingCards: [] };
    for (const action of sent) {
      if (!acceptIntent(action, { spectator: false, seat: 0 }, host.game)) continue;
      host = tabletopReducer(host, prepareHostAction(action, host.game, 0)) as typeof host;
    }

    const held = (id: string) => (host.game.widgets[id] as HolderWidget).childIds.length;
    expect([held('hand0'), held('hand1')]).toEqual([5, 5]);
    expect((host.game.widgets.deck as unknown as { cardIds: string[] }).cardIds).toHaveLength(2);
  });
});
