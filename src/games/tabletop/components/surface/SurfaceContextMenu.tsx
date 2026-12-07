/**
 * Widget context menu wired to the table actions [ID: GAME-TABLETOP-SURFACE-CONTEXT-MENU]
 *
 * Right click, the native long press on touch, or a long press on a deck/bag released
 * without moving. Flip and shuffle/roll use the same actions as F / S and shaking.
 */
import React from 'react';
import type { TabletopAction } from '../../logic/tabletopReducer';
import type { HiddenZone, TabletopWidget } from '../../logic/types';
import { areaDropPosition, movableToArea } from '../../logic/playerAreas';
import { useTranslation } from 'react-i18next';
import { flipActionFor, flipTopActionFor, shakeActionFor } from '../../logic/tableGestures';
import { useZOrderShortcuts } from '../../hooks/useZOrderShortcuts';
import { dealActions, handsInSeatOrder } from '../../logic/dealCards';
import { WidgetContextMenu, type WidgetContextMenuPosition } from './WidgetContextMenu';

interface SurfaceContextMenuProps {
  position: WidgetContextMenuPosition | null;
  widgets: Record<string, TabletopWidget>;
  selectedIds: string[];
  onToggleSelect: (widgetId: string) => void;
  onClose: () => void;
  dispatch: React.Dispatch<TabletopAction>;
  /** The viewer's hand (draw target); absent for spectators. */
  handHolderId?: string;
  /** #928: areas the viewer may put a piece into (`areaTargets`). */
  areas?: HiddenZone[];
}

export const SurfaceContextMenu: React.FC<SurfaceContextMenuProps> = ({
  position,
  widgets,
  selectedIds,
  onToggleSelect,
  onClose,
  dispatch,
  handHolderId,
  areas = [],
}) => {
  const { t } = useTranslation();
  const widget = position ? widgets[position.widgetId] : undefined;
  const areaItems =
    widget && movableToArea(widget)
      ? areas.map((zone) => ({
          id: zone.id,
          label: t('games.tabletop.playerAreas.moveTo', {
            name: zone.label || t('games.tabletop.playerN', { n: (zone.ownerSeat ?? 0) + 1 }),
            visibility: t(`games.tabletop.playerAreas.${zone.revealed ? 'shown' : 'hidden'}`),
          }),
        }))
      : [];
  const reorderWidget = useZOrderShortcuts(selectedIds, dispatch);
  const run = (action: TabletopAction | null) => action && dispatch(action);

  return (
    <WidgetContextMenu
      position={position}
      widget={widget}
      isSelected={position ? selectedIds.includes(position.widgetId) : false}
      onClose={onClose}
      onToggleSelect={onToggleSelect}
      onToggleShowAlways={(id, cur) =>
        dispatch({ type: 'SET_WIDGET_SHOW_ALWAYS', payload: { widgetId: id, showAlways: !cur } })
      }
      onScaleWidget={(id, factor) =>
        dispatch({ type: 'SCALE_WIDGETS', payload: { widgetIds: [id], factor } })
      }
      onResetWidgetScale={(id) =>
        dispatch({ type: 'RESET_WIDGET_SCALE', payload: { widgetIds: [id] } })
      }
      onSetStackDisplay={(deckId, display) =>
        dispatch({ type: 'SET_STACK_DISPLAY', payload: { deckId, display } })
      }
      onZOrder={reorderWidget}
      onFlip={(id) => run(flipActionFor(widgets[id]))}
      onShake={(id) => run(shakeActionFor(widgets[id]))}
      onFlipTop={(id) => run(flipTopActionFor(widgets[id]))}
      onDrawToHand={
        handHolderId
          ? (deckId) =>
              dispatch({ type: 'DRAW_CARD', payload: { deckId, targetHolderId: handHolderId } })
          : undefined
      }
      areas={areaItems}
      onMoveToArea={(id, zoneId) => {
        const zone = areas.find((z) => z.id === zoneId);
        if (zone && widgets[id])
          dispatch({
            type: 'MOVE_WIDGET',
            payload: { id, ...areaDropPosition(zone, widgets[id], widgets) },
          });
      }}
      onDeal={
        handHolderId && handsInSeatOrder(widgets).length > 1
          ? (deckId, perHand) => dealActions(widgets, deckId, perHand).forEach(dispatch)
          : undefined
      }
    />
  );
};
