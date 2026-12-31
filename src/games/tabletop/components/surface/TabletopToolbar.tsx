/**
 * Floating canvas tools: selection mode, hidden zone, zoom and fit [ID: GAME-TABLETOP-TOOLBAR]
 *
 * The rules and the game menu are in the header (`TableGameMenu`).
 */
import React from 'react';
import { Paper, Tooltip, IconButton, Typography } from '@mui/material';
import ZoomInIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutIcon from '@mui/icons-material/ZoomOutRounded';
import RestartAltIcon from '@mui/icons-material/RestartAltRounded';
import HighlightAltIcon from '@mui/icons-material/HighlightAltRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import { Divider } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { HiddenZoneTool } from '../../hooks/useHiddenZoneTool';

interface TabletopToolbarProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  isSelectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  /** Draws a new hidden zone on the table; missing for spectators. */
  zoneTool?: Pick<HiddenZoneTool, 'drawing' | 'toggleDrawing'>;
  /** Distance of the drawing hint from the table's top edge (below the editor toolbar). */
  hintTop?: number;
  /** Edit mode: keep clear of the widget inspector (320 px wide, right edge) on wider screens. */
  besideInspector?: boolean;
}

export const TabletopToolbar: React.FC<TabletopToolbarProps> = ({
  onZoomIn,
  onZoomOut,
  onResetView,
  isSelectionMode = false,
  onToggleSelectionMode,
  zoneTool,
  hintTop = 20,
  besideInspector = false,
}) => {
  const { t } = useTranslation();

  return (
    <>
      {zoneTool?.drawing && (
        <Paper
          role="status"
          elevation={0}
          sx={{
            position: 'absolute',
            top: hintTop,
            left: 0,
            right: 0,
            mx: 'auto',
            px: 1.5,
            py: 1,
            width: 'fit-content',
            maxWidth: 'calc(100% - 24px)',
            pointerEvents: 'none',
            zIndex: 1100,
          }}
        >
          <Typography variant="body2">{t('games.tabletop.drawZoneHint')}</Typography>
        </Paper>
      )}
      <Paper
        elevation={0}
        sx={{
          position: 'absolute',
          bottom: 20,
          right: besideInspector ? { xs: 20, sm: 344 } : 20,
          borderRadius: 3,
          bgcolor: 'background.paper',
          p: 0.5,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          zIndex: 1000,
        }}
      >
        {onToggleSelectionMode && (
          <Tooltip
            title={
              isSelectionMode
                ? t('games.tabletop.selectionModeActive')
                : t('games.tabletop.selectionMode')
            }
          >
            <IconButton
              size="small"
              onClick={onToggleSelectionMode}
              color={isSelectionMode ? 'primary' : 'default'}
            >
              <HighlightAltIcon />
            </IconButton>
          </Tooltip>
        )}

        {zoneTool && (
          <Tooltip
            title={
              zoneTool.drawing
                ? t('games.tabletop.cancelDrawZone')
                : t('games.tabletop.addHiddenZone')
            }
          >
            <IconButton
              size="small"
              onClick={zoneTool.toggleDrawing}
              color={zoneTool.drawing ? 'primary' : 'default'}
            >
              <VisibilityOffIcon />
            </IconButton>
          </Tooltip>
        )}

        {(onToggleSelectionMode || zoneTool) && (
          <Divider orientation="vertical" flexItem sx={{ my: 0.5 }} />
        )}

        <Tooltip title={t('games.tabletop.zoomIn')}>
          <IconButton size="small" onClick={onZoomIn}>
            <ZoomInIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title={t('games.tabletop.zoomOut')}>
          <IconButton size="small" onClick={onZoomOut}>
            <ZoomOutIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title={t('games.tabletop.resetView')}>
          <IconButton size="small" onClick={onResetView}>
            <RestartAltIcon />
          </IconButton>
        </Tooltip>
      </Paper>
    </>
  );
};
