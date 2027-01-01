/**
 * Layer rendering Hidden Zones (Fog of War) over the table [ID: GAME-TABLETOP-HIDDEN-ZONE-LAYER]
 */
import React, { useState } from 'react';
import { alpha, Box, Typography, Menu, MenuItem, ListItemIcon, ListItemText } from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineRounded';
import type { HiddenZone, TabletopWidget } from '../../logic/types';
import { gripSide } from '../../logic/zoneGrip';
import type { TabletopAction } from '../../logic/tabletopReducer';
import { useTranslation } from 'react-i18next';
import { useHiddenZoneEditing } from './useHiddenZoneEditing';
import { HANDLE_HIT, ZoneEditFrame, ZoneRevealToggle } from './HiddenZoneControls';
import { ZoneDrawLayer } from './ZoneDrawLayer';
import type { HiddenZoneTool } from '../../hooks/useHiddenZoneTool';

interface HiddenZoneLayerProps {
  hiddenZones?: Record<string, HiddenZone>;
  currentSeatIndex?: number;
  table: { width: number; height: number };
  /** Pieces on the table near the view: the move grips keep off them. */
  widgets: readonly TabletopWidget[];
  /** Zoom of the table. */
  scale: number;
  tool: HiddenZoneTool;
  dispatch: React.Dispatch<TabletopAction>;
}

export const HiddenZoneLayer: React.FC<HiddenZoneLayerProps> = ({
  hiddenZones,
  currentSeatIndex,
  table,
  widgets,
  scale,
  tool,
  dispatch,
}) => {
  const { t } = useTranslation();
  const onToggleReveal = (id: string) => dispatch({ type: 'TOGGLE_ZONE_REVEAL', payload: { id } });
  const onRemoveZone = (id: string) => dispatch({ type: 'REMOVE_HIDDEN_ZONE', payload: { id } });
  const editing = useHiddenZoneEditing({
    table,
    canEdit: tool.canEdit,
    onMove: (id, dx, dy) => dispatch({ type: 'MOVE_HIDDEN_ZONE', payload: { id, dx, dy } }),
    onResize: (id, rect) => dispatch({ type: 'RESIZE_HIDDEN_ZONE', payload: { id, ...rect } }),
    canPlace: tool.canPlace,
    onBlocked: tool.notifyBlocked,
  });
  const [menuAnchor, setMenuAnchor] = useState<{
    mouseX: number;
    mouseY: number;
    zoneId: string;
  } | null>(null);

  const zones = Object.values(hiddenZones ?? {});

  const handleContextMenu = (e: React.MouseEvent, zoneId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuAnchor({
      mouseX: e.clientX,
      mouseY: e.clientY,
      zoneId,
    });
  };

  const activeZone = menuAnchor ? hiddenZones?.[menuAnchor.zoneId] : null;

  return (
    <>
      {zones.map((zone) => {
        const isOwner =
          zone.ownerSeat !== undefined &&
          currentSeatIndex !== undefined &&
          zone.ownerSeat === currentSeatIndex;

        const isRevealed = Boolean(zone.revealed);
        const zoneColor = zone.color || '#212121';
        const canDragBody = tool.canDragBody(zone);
        const rect = editing.getRect(zone);
        // A zone you can see into must not cover its pieces: labels go to the top edge and
        // clicks pass through to the widgets (except in edit mode, where the zone is dragged).
        const seeThrough = isOwner || isRevealed;
        // A zone without a label of its own is named in the viewer's language, with its seat.
        const fallback = (key: string) =>
          zone.ownerSeat === undefined || isOwner
            ? t(key)
            : `${t(key)} · ${t('games.tabletop.playerN', { n: zone.ownerSeat + 1 })}`;

        return (
          <Box
            key={zone.id}
            onContextMenu={(e) => handleContextMenu(e, zone.id)}
            onPointerDown={canDragBody ? (e) => editing.onBodyPointerDown(e, zone) : undefined}
            sx={{
              position: 'absolute',
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
              zIndex: isOwner || isRevealed ? 4000 : 9000,
              bgcolor: isRevealed ? 'rgba(0, 0, 0, 0.1)' : isOwner ? `${zoneColor}33` : zoneColor,
              border: '2px dashed',
              borderColor: isRevealed ? 'success.main' : zoneColor,
              borderRadius: 2,
              boxShadow: isRevealed ? 'none' : isOwner ? 'none' : '0 8px 30px rgba(0, 0, 0, 0.85)',
              display: 'flex',
              flexDirection: seeThrough ? 'row' : 'column',
              alignItems: seeThrough ? 'flex-start' : 'center',
              justifyContent: 'center',
              gap: 1,
              pt: seeThrough ? 0.5 : 0,
              pointerEvents: canDragBody || !seeThrough ? 'auto' : 'none',
              cursor: canDragBody ? 'move' : 'context-menu',
              touchAction: canDragBody ? 'none' : undefined,
              userSelect: 'none',
              transition: 'background-color 0.2s, border-color 0.2s',
            }}
          >
            <Box
              sx={{
                bgcolor: 'rgba(0,0,0,0.7)',
                color: 'common.white',
                pointerEvents: 'auto',
                px: 1.5,
                py: 0.5,
                borderRadius: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                border: (theme) => `1px solid ${alpha(theme.palette.common.white, 0.2)}`,
              }}
            >
              {isRevealed ? (
                <>
                  <VisibilityIcon fontSize="small" sx={{ color: 'success.main' }} />
                  <Typography variant="caption" sx={{ fontWeight: 'bold' }}>
                    {zone.label || fallback('games.tabletop.zoneRevealed')}
                  </Typography>
                </>
              ) : isOwner ? (
                <>
                  <VisibilityIcon fontSize="small" sx={{ color: 'secondary.main' }} />
                  <Typography variant="caption" sx={{ fontWeight: 'bold' }}>
                    {zone.label || t('games.tabletop.zoneOwnerView')}
                  </Typography>
                </>
              ) : (
                <>
                  <VisibilityOffIcon fontSize="small" sx={{ color: 'warning.main' }} />
                  <Typography variant="caption" sx={{ fontWeight: 'bold' }}>
                    {zone.label || fallback('games.tabletop.zoneHidden')}
                  </Typography>
                </>
              )}
            </Box>
            {isOwner && (
              <ZoneRevealToggle revealed={isRevealed} onToggle={() => onToggleReveal(zone.id)} />
            )}
          </Box>
        );
      })}

      {zones.filter(tool.canEdit).map((zone) => (
        <ZoneEditFrame
          key={zone.id}
          zoneId={zone.id}
          rect={editing.getRect(zone)}
          scale={scale}
          // From the stored zone, so the grip stays at its side while it is dragged.
          side={gripSide(table, zone, HANDLE_HIT / scale, widgets)}
          resizable={tool.isResizable(zone)}
          blocked={editing.isBlocked(zone)}
          onGripPointerDown={(e) => editing.onBodyPointerDown(e, zone)}
          onCornerPointerDown={(e, corner) => editing.onCornerPointerDown(e, zone, corner)}
          onSelect={() => tool.select(zone.id)}
          onContextMenu={(e) => handleContextMenu(e, zone.id)}
        />
      ))}
      {tool.drawing && (
        <ZoneDrawLayer
          table={table}
          scale={scale}
          isFree={tool.isFreeForNew}
          onDraw={tool.addZone}
        />
      )}

      <Menu
        open={menuAnchor !== null}
        onClose={() => setMenuAnchor(null)}
        anchorReference="anchorPosition"
        anchorPosition={
          menuAnchor !== null ? { top: menuAnchor.mouseY, left: menuAnchor.mouseX } : undefined
        }
      >
        {activeZone && (
          <MenuItem
            onClick={() => {
              if (activeZone) onToggleReveal(activeZone.id);
              setMenuAnchor(null);
            }}
          >
            <ListItemIcon>
              {activeZone.revealed ? (
                <VisibilityOffIcon fontSize="small" />
              ) : (
                <VisibilityIcon fontSize="small" />
              )}
            </ListItemIcon>
            <ListItemText>
              {activeZone.revealed ? t('games.tabletop.hideZone') : t('games.tabletop.revealZone')}
            </ListItemText>
          </MenuItem>
        )}
        {activeZone && (
          <MenuItem
            onClick={() => {
              if (activeZone) onRemoveZone(activeZone.id);
              setMenuAnchor(null);
            }}
            sx={{ color: 'error.main' }}
          >
            <ListItemIcon sx={{ color: 'error.main' }}>
              <DeleteOutlineIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('games.tabletop.deleteZone')}</ListItemText>
          </MenuItem>
        )}
      </Menu>
    </>
  );
};
