import React, { useRef, useState, useMemo } from 'react';
import { Box } from '@mui/material';
import { TabletopToolbar } from './TabletopToolbar';
import { FlyingCardsLayer } from './FlyingCardsLayer';
import type { TabletopGameState, TabletopAction } from '../../logic/tabletopReducer';
import type { TabletopWidget } from '../../logic/types';
import { useTabletopEngine } from '../../hooks/useTabletopEngine';
import { useViewportCulling } from '../../hooks/useViewportCulling';
import { useTabletopSelection } from '../../hooks/useTabletopSelection';
import { useObscuredWidgetIds } from '../../hooks/useObscuredWidgetIds';
import { useSeatView } from '../../hooks/useSeatView';
import { BoardWidgetLayer } from './BoardWidgetLayer';
import { SelectionHighlightLayer } from './SelectionHighlightLayer';
import { SelectionFloatingBar } from './SelectionFloatingBar';
import { HiddenZoneLayer } from './HiddenZoneLayer';
import type { WidgetContextMenuPosition } from './WidgetContextMenu';
import { SurfaceContextMenu } from './SurfaceContextMenu';
import { useTableKeyShortcuts } from '../../hooks/useTableKeyShortcuts';
import { useHiddenZoneTool } from '../../hooks/useHiddenZoneTool';
import { getSeatWidgets } from '../../logic/seatLogic';
import { filterBoardHolders, filterBoardWidgets, withFanCards } from '../../logic/boardFilter';
import { SurfaceSeatControls } from './SurfaceSeatControls';
import { useFitToScreen } from '../../hooks/useFitToScreen';
import { BoardDragOverlay } from './BoardDragOverlay';
import { useAssetUrl } from '../../hooks/useAssetUrls';
import { areaTargets } from '../../logic/playerAreas';
import { boardCanvasSx } from './boardCanvasSx';

interface TabletopSurfaceProps {
  state: TabletopGameState;
  dispatch: React.Dispatch<TabletopAction>;
  isTvMode?: boolean;
  /** Pass and play: seats change only through the handover cover. */
  hideSeatSelector?: boolean;
  editMode?: boolean;
  /** Spectator device: the table can be viewed, panned and zoomed but never changed. */
  readOnly?: boolean;
  /** Host table: the selection can be deleted (phones may not, #685). */
  canDeleteSelection?: boolean;
  /** Top offset of the selection bar (below the editor toolbar). */
  selectionBarTop?: number;
  /** Initial view centred on this box instead of the whole table (phone "My area"). */
  focus?: Parameters<typeof useFitToScreen>[4];
  /** Room device: its seat from the room (`null`: none) decides hand, zones and areas. */
  viewerSeat?: number | null;
}

export const TabletopSurface: React.FC<TabletopSurfaceProps> = ({
  state,
  dispatch: seatDispatch,
  isTvMode = false,
  hideSeatSelector = false,
  editMode = false,
  readOnly = false,
  canDeleteSelection = false,
  selectionBarTop,
  focus,
  viewerSeat,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [contextMenuPos, setContextMenuPos] = useState<WidgetContextMenuPosition | null>(null);

  const { game, flyingCards } = state;
  const tableImage = useAssetUrl(game.table.backgroundImageUrl);
  const seats = useMemo(() => getSeatWidgets(game.widgets), [game.widgets]);
  const { activeSeat, zoneSeat, isSpectator, handHolder, dispatch } = useSeatView(state, {
    readOnly,
    roomSeat: viewerSeat,
    dispatch: seatDispatch,
  });
  const obscuredIds = useObscuredWidgetIds(game, zoneSeat);
  const selection = useTabletopSelection({ dispatch, obscuredIds });

  const {
    transform,
    setTransform,
    activeDragId,
    isDraggingActive,
    dragFrames,
    grabOffset,
    handlePointerDownWidget,
    handleStartPan,
    zoomIn,
    zoomOut,
    hoveredTargetId,
    isPressingSource,
  } = useTabletopEngine({
    tableWidth: game.table.width,
    tableHeight: game.table.height,
    tableGridSnap: game.table.gridSnap,
    widgets: game.widgets,
    currentSeatIndex: zoneSeat,
    handHolderId: handHolder?.id,
    canDraw: !isSpectator,
    onMoveWidget: (id, x, y, gesture) =>
      dispatch({ type: 'MOVE_WIDGET', payload: { id, x, y, gesture } }),
    onSnapToHolder: (widgetId, holderId, gesture) =>
      dispatch({ type: 'SNAP_TO_HOLDER', payload: { widgetId, holderId, gesture } }),
    onDoubleClickWidget: (cardId) => dispatch({ type: 'FLIP_CARD', payload: { cardId } }),
    onDrawCardAt: (deckId, x, y, cardId, faceUp) =>
      dispatch({ type: 'DRAW_CARD', payload: { deckId, position: { x, y }, cardId, faceUp } }),
    onDrawFromBag: (bagId, position, spawnedId) =>
      dispatch({ type: 'DRAW_FROM_BAG', payload: { bagId, position, spawnedId } }),
    onShake: dispatch,
    onLongPressRelease: (widgetId, mouseX, mouseY) =>
      setContextMenuPos({ mouseX, mouseY, widgetId }),
    containerRef,
    // The shared table fills the screen; local play and phones show the viewer's hand below it.
    dockBelow: !isTvMode,
  });
  const trackHover = useTableKeyShortcuts(game.widgets, activeDragId, dispatch);

  const visibleIds = useViewportCulling(
    game.widgets,
    transform,
    containerSize.width,
    containerSize.height,
  );

  const boardHolders = useMemo(
    () => filterBoardHolders(game.widgets, visibleIds, isTvMode),
    [game.widgets, visibleIds, isTvMode],
  );
  const boardWidgets = useMemo(
    () => withFanCards(filterBoardWidgets(game.widgets, visibleIds, isTvMode), game.widgets),
    [game.widgets, visibleIds, isTvMode],
  );
  const fitToScreen = useFitToScreen(containerRef, game, setTransform, setContainerSize, focus);
  const onPointerDownBoardWidget = (e: React.PointerEvent, w: TabletopWidget) => {
    if (isSpectator) return; // bubbles up to the board pan
    if (!selection.handleWidgetClick(w.id, e.shiftKey)) handlePointerDownWidget(e, w);
  };

  const ownsTable = canDeleteSelection && !isSpectator;
  const zoneTool = useHiddenZoneTool(
    { seat: zoneSeat, color: activeSeat?.color, ownsTable, editMode, isTvMode },
    dispatch,
    game.hiddenZones,
  );

  return (
    <Box
      ref={containerRef}
      onPointerDown={handleStartPan}
      onPointerOver={trackHover}
      sx={{
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        bgcolor: 'background.default',
        cursor: 'grab',
        touchAction: 'none',
      }}
    >
      <Box
        id="tabletop-board-canvas"
        sx={boardCanvasSx(game.table, transform, tableImage, isTvMode)}
      >
        <BoardWidgetLayer
          holders={boardHolders}
          widgets={boardWidgets}
          hoveredTargetId={hoveredTargetId}
          draggingId={isDraggingActive ? activeDragId : null}
          dragFrames={dragFrames}
          obscuredIds={obscuredIds}
          dispatch={dispatch}
          onPointerDownWidget={onPointerDownBoardWidget}
          onContextMenuWidget={(e, w) => {
            e.preventDefault();
            e.stopPropagation();
            if (isSpectator) return;
            // Touch long press on a deck/bag picks it up; its menu opens on release.
            if (isPressingSource()) return;
            setContextMenuPos({ mouseX: e.clientX, mouseY: e.clientY, widgetId: w.id });
          }}
        />
        <SelectionHighlightLayer
          selectedWidgetIds={selection.selectedWidgetIds}
          widgets={game.widgets}
        />
        <HiddenZoneLayer
          hiddenZones={game.hiddenZones}
          currentSeatIndex={zoneSeat}
          table={game.table}
          widgets={boardWidgets}
          scale={transform.scale}
          tool={zoneTool}
          dispatch={dispatch}
        />
        <FlyingCardsLayer
          flyingCards={flyingCards}
          widgets={game.widgets}
          tableWidth={game.table.width}
          tableHeight={game.table.height}
          obscuredIds={obscuredIds}
          onFinishAnimation={(id) =>
            // Local clean-up, also on devices that may not change the table.
            seatDispatch({ type: 'FINISH_ANIMATION', payload: { animationId: id } })
          }
        />
      </Box>

      <SelectionFloatingBar selection={selection} canDelete={ownsTable} top={selectionBarTop} />

      <SurfaceSeatControls
        seats={seats}
        widgets={game.widgets}
        currentSeatId={viewerSeat === undefined ? state.currentSeatId : activeSeat?.id}
        dispatch={seatDispatch}
        fixedSeat={viewerSeat !== undefined}
        hideSelector={isTvMode || hideSeatSelector}
      />

      {!isTvMode && (
        <TabletopToolbar
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onResetView={fitToScreen}
          isSelectionMode={selection.isSelectionMode}
          onToggleSelectionMode={isSpectator ? undefined : selection.toggleSelectionMode}
          zoneTool={isSpectator ? undefined : zoneTool}
          hintTop={selectionBarTop}
          besideInspector={editMode}
        />
      )}

      <BoardDragOverlay
        widget={activeDragId && isDraggingActive ? game.widgets[activeDragId] : null}
        dragFrames={dragFrames}
        grabOffset={grabOffset}
        scale={transform.scale}
        obscured={activeDragId !== null && obscuredIds.has(activeDragId)}
      />

      <SurfaceContextMenu
        position={contextMenuPos}
        widgets={game.widgets}
        selectedIds={selection.selectedWidgetIds}
        onToggleSelect={(id) => selection.handleWidgetClick(id, true)}
        onClose={() => setContextMenuPos(null)}
        dispatch={dispatch}
        handHolderId={isSpectator ? undefined : handHolder?.id}
        areas={isSpectator ? [] : areaTargets(game.hiddenZones, zoneSeat, canDeleteSelection)}
      />
    </Box>
  );
};
