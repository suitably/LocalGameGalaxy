import React, { useState } from 'react';
import { Box, ButtonBase, IconButton, Menu, MenuItem, Popover } from '@mui/material';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import PaletteRoundedIcon from '@mui/icons-material/PaletteRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import { useTranslation } from 'react-i18next';
import { EraserIcon } from './EraserIcon';
import { DrawingMoreMenu } from './DrawingMoreMenu';
import {
  MORE_COLORS,
  QUICK_COLORS,
  STROKE_WIDTHS,
  type DrawingToolState,
  type DrawingToolType,
} from './drawingTools';
import { MORE_TOOLS } from './moreTools';
import { drawingToolbarSx, strokeSampleSx, swatchSx, toolButtonSx } from './drawingToolbarStyles';
import type { DrawingToolActions } from './useDrawingTools';

interface DrawingToolbarProps {
  state: DrawingToolState;
  actions: DrawingToolActions;
}

type OpenMenu = { name: 'width' | 'colors' | 'more'; anchor: HTMLElement } | null;

/** The tools a party drawing needs, for a phone; everything else is in the "more" menu (#1282). */
export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({ state, actions }) => {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<OpenMenu>(null);
  const close = () => setMenu(null);
  const anchorOf = (name: NonNullable<OpenMenu>['name']) =>
    menu?.name === name ? menu.anchor : null;
  const opener = (name: NonNullable<OpenMenu>['name'], label: string) => ({
    'aria-label': label,
    'aria-haspopup': true,
    onClick: (event: React.MouseEvent<HTMLElement>) =>
      setMenu({ name, anchor: event.currentTarget }),
  });
  const toolButton = (tool: DrawingToolType) => ({
    'aria-label': t(`drawing.tools.${tool}`),
    'aria-pressed': state.tool === tool,
    onClick: () => actions.setTool(tool),
    sx: toolButtonSx(state.tool === tool),
  });

  const swatch = ({ name, value }: (typeof QUICK_COLORS)[number]) => {
    const selected = state.strokeColor === value;
    return (
      <ButtonBase
        key={name}
        aria-label={t(`drawing.colors.${name}`)}
        aria-pressed={selected}
        onClick={() => {
          actions.setColor(value);
          close();
        }}
        sx={swatchSx(value, selected)}
      />
    );
  };

  const otherTool = MORE_TOOLS.find(({ tool }) => tool === state.tool);
  const MoreIcon = otherTool?.Icon ?? MoreHorizRoundedIcon;
  const otherColor = !QUICK_COLORS.some(({ value }) => value === state.strokeColor);

  return (
    <Box role="toolbar" aria-label={t('drawing.toolbar')} sx={drawingToolbarSx}>
      <Box>
        <IconButton {...toolButton('freedraw')}>
          <EditRoundedIcon />
        </IconButton>
        <IconButton {...toolButton('eraser')}>
          <EraserIcon />
        </IconButton>
        <IconButton {...opener('width', t('drawing.strokeWidth'))} sx={toolButtonSx(false)}>
          <Box component="span" sx={strokeSampleSx(state.strokeWidth)} />
        </IconButton>
        <IconButton aria-label={t('drawing.undo')} onClick={actions.undo} sx={toolButtonSx(false)}>
          <UndoRoundedIcon />
        </IconButton>
        <IconButton
          {...opener('more', t('drawing.moreTools'))}
          sx={toolButtonSx(otherTool != null)}
        >
          <MoreIcon />
        </IconButton>
      </Box>
      <Box role="group" aria-label={t('drawing.color')}>
        {QUICK_COLORS.map(swatch)}
        <IconButton
          {...opener('colors', t('drawing.moreColors'))}
          sx={{ ...toolButtonSx(otherColor), ...(otherColor && { color: state.strokeColor }) }}
        >
          <PaletteRoundedIcon />
        </IconButton>
      </Box>

      <Menu anchorEl={anchorOf('width')} open={menu?.name === 'width'} onClose={close}>
        {STROKE_WIDTHS.map(({ name, value }) => (
          <MenuItem
            key={name}
            selected={state.strokeWidth === value}
            onClick={() => {
              actions.setStrokeWidth(value);
              close();
            }}
            sx={{ minHeight: 48, gap: 2 }}
          >
            <Box component="span" sx={strokeSampleSx(value)} />
            {t(`drawing.widths.${name}`)}
          </MenuItem>
        ))}
      </Menu>
      <Popover
        anchorEl={anchorOf('colors')}
        open={menu?.name === 'colors'}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 48px)', p: 0.5 }}>
          {MORE_COLORS.map(swatch)}
        </Box>
      </Popover>
      <DrawingMoreMenu
        anchorEl={anchorOf('more')}
        onClose={close}
        state={state}
        actions={actions}
      />
    </Box>
  );
};
