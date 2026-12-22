/**
 * Shared frame of bottom sheets and side panels: header (icon, title, actions, close), scroll body,
 * optional footer and safe-area padding [ID: COMP-SHEET-FRAME]
 */
import React, { useId } from 'react';
import { Box, Dialog, Drawer, IconButton, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import { useTranslation } from 'react-i18next';
import { useIsPhone } from '../../hooks/useBreakpoint';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../lib/safeArea';
import { SheetDragHandle } from './SheetDragHandle';
import { sheetPaperSx, type SheetAnchor } from './sheetPaper';

export interface SheetFrameProps {
  open: boolean;
  onClose: () => void;
  anchor: SheetAnchor;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  /** Header buttons, left of the close button. */
  actions?: React.ReactNode;
  /** Stays below the scrolling body. */
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** Height cap of a bottom sheet. */
  maxHeight?: string;
  /** Width cap of a bottom sheet, centred. */
  maxWidth?: number;
  /** Space covered at the bottom of the screen (e.g. a mini player), safe area included. */
  bottomOffset?: string;
  /** Keep the page behind visible instead of dimming it. */
  clearBackdrop?: boolean;
  /** Layer above in-game bars, like a dialog. */
  aboveBars?: boolean;
  /** Body without its default padding, for lists that reach the edges. */
  flush?: boolean;
}

export const SheetFrame: React.FC<SheetFrameProps> = ({
  open,
  onClose,
  anchor,
  title,
  subtitle,
  icon,
  actions,
  footer,
  children,
  maxHeight = '90dvh',
  maxWidth,
  bottomOffset,
  clearBackdrop,
  aboveBars,
  flush,
}) => {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  const titleId = useId();
  const paperSx = sheetPaperSx(anchor, { maxHeight, maxWidth, bottomOffset });

  const content = (
    <>
      {anchor === 'bottom' && isPhone && <SheetDragHandle onDismiss={onClose} />}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          py: 1,
          flexShrink: 0,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        {icon}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography id={titleId} variant="h6" component="h2" noWrap fontWeight={700}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" color="text.secondary" noWrap>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions}
        <IconButton aria-label={t('common.close')} onClick={onClose} edge="end">
          <CloseIcon />
        </IconButton>
      </Box>
      <Box sx={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', p: flush ? 0 : 2 }}>
        {children}
      </Box>
      {footer && (
        <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: 'divider', p: 1.5 }}>{footer}</Box>
      )}
    </>
  );

  if (anchor === 'fullScreen') {
    return (
      <Dialog
        fullScreen
        open={open}
        onClose={onClose}
        aria-labelledby={titleId}
        slotProps={{
          paper: {
            sx: {
              pt: SAFE_TOP,
              pb: SAFE_BOTTOM,
              pl: SAFE_LEFT,
              pr: SAFE_RIGHT,
              boxSizing: 'border-box',
              borderRadius: 0,
            },
          },
        }}
      >
        {content}
      </Dialog>
    );
  }

  return (
    <Drawer
      anchor={anchor}
      open={open}
      onClose={onClose}
      sx={aboveBars ? { zIndex: (theme) => theme.zIndex.modal } : undefined}
      slotProps={{
        backdrop: { invisible: clearBackdrop },
        paper: {
          role: 'dialog',
          'aria-modal': true,
          'aria-labelledby': titleId,
          sx: paperSx,
        },
      }}
    >
      {content}
    </Drawer>
  );
};
