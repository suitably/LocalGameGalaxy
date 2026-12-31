/**
 * Controls of a hidden zone: reveal toggle, move grip and resize handles [ID: GAME-TABLETOP-HIDDEN-ZONE-CONTROLS]
 */
import React from 'react';
import { alpha, Box, Button, ButtonBase, Tooltip } from '@mui/material';
import OpenWithIcon from '@mui/icons-material/OpenWithRounded';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import { useTranslation } from 'react-i18next';
import type { ZoneRect } from '../../logic/hiddenZoneLogic';
import { gripCenter, type GripSide } from '../../logic/zoneGrip';
import { ZONE_FRAME_ATTRIBUTE } from '../../hooks/useHiddenZoneTool';
import type { ZoneCorner } from './useHiddenZoneEditing';

/** Touch target of the grip and handles, in px on the screen. */
export const HANDLE_HIT = 40;
const CORNERS: ZoneCorner[] = ['nw', 'ne', 'sw', 'se'];

interface ToggleProps {
  revealed: boolean;
  onToggle: () => void;
}

/** Eye button with a state label; its pointer-down never starts a zone drag. */
export const ZoneRevealToggle: React.FC<ToggleProps> = ({ revealed, onToggle }) => {
  const { t } = useTranslation();
  const label = revealed ? t('games.tabletop.zoneVisibleToAll') : t('games.tabletop.zoneOnlyYou');
  const action = revealed ? t('games.tabletop.hideZone') : t('games.tabletop.revealZone');
  return (
    <Button
      size="small"
      variant="contained"
      color={revealed ? 'success' : 'secondary'}
      title={action}
      aria-label={`${label}: ${action}`}
      aria-pressed={revealed}
      startIcon={revealed ? <VisibilityIcon /> : <VisibilityOffIcon />}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      sx={{ minHeight: HANDLE_HIT, minWidth: HANDLE_HIT, pointerEvents: 'auto' }}
    >
      {label}
    </Button>
  );
};

interface FrameProps {
  zoneId: string;
  rect: ZoneRect;
  /** Zoom of the table; grip and handles keep their size on the screen. */
  scale: number;
  /** Side of the zone the move grip lies at. */
  side: GripSide;
  /** Selected, or edit mode: the corners can be dragged. */
  resizable: boolean;
  /** Dragged over a place the zone may not have: the area turns red, above every cover. */
  blocked: boolean;
  onGripPointerDown: (e: React.PointerEvent) => void;
  onCornerPointerDown: (e: React.PointerEvent, corner: ZoneCorner) => void;
  onSelect: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

/**
 * Move grip beside the zone and four corner handles, all with 40px touch targets. It lies above
 * every zone and lets everything but its controls through to the table.
 */
export const ZoneEditFrame: React.FC<FrameProps> = ({
  zoneId,
  rect,
  scale,
  side,
  resizable,
  blocked,
  onGripPointerDown,
  onCornerPointerDown,
  onSelect,
  onContextMenu,
}) => {
  const { t } = useTranslation();
  const grip = gripCenter(rect, side, HANDLE_HIT / scale);
  return (
    <Box
      {...{ [ZONE_FRAME_ATTRIBUTE]: zoneId }}
      onContextMenu={onContextMenu}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
      sx={{ position: 'absolute', zIndex: 9200, pointerEvents: 'none' }}
    >
      {blocked && (
        <Box
          data-testid="zone-blocked"
          sx={{
            position: 'absolute',
            inset: 0,
            border: `${2 / scale}px dashed`,
            borderColor: 'error.main',
            bgcolor: (theme) => alpha(theme.palette.error.main, 0.25),
          }}
        />
      )}
      {resizable &&
        CORNERS.map((corner) => (
          <Box
            key={corner}
            data-testid={`zone-handle-${corner}`}
            onPointerDown={(e) => onCornerPointerDown(e, corner)}
            sx={{
              position: 'absolute',
              width: HANDLE_HIT,
              height: HANDLE_HIT,
              [corner.startsWith('n') ? 'top' : 'bottom']: -HANDLE_HIT / 2,
              [corner.endsWith('w') ? 'left' : 'right']: -HANDLE_HIT / 2,
              transform: `scale(${1 / scale})`,
              cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
              pointerEvents: 'auto',
              touchAction: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              '&::after': {
                content: '""',
                width: 16,
                height: 16,
                borderRadius: '50%',
                bgcolor: 'secondary.main',
                border: (theme) => `2px solid ${alpha(theme.palette.common.white, 0.9)}`,
              },
            }}
          />
        ))}
      <Tooltip title={t('games.tabletop.moveZone')}>
        <ButtonBase
          onPointerDown={(e) => {
            onSelect();
            onGripPointerDown(e);
          }}
          onClick={onSelect}
          style={{
            left: grip.x - HANDLE_HIT / 2,
            top: grip.y - HANDLE_HIT / 2,
            transform: `scale(${1 / scale})`,
          }}
          sx={{
            position: 'absolute',
            width: HANDLE_HIT,
            height: HANDLE_HIT,
            borderRadius: '50%',
            bgcolor: 'secondary.main',
            color: 'secondary.contrastText',
            cursor: 'move',
            pointerEvents: 'auto',
            touchAction: 'none',
          }}
        >
          <OpenWithIcon fontSize="small" />
        </ButtonBase>
      </Tooltip>
    </Box>
  );
};
