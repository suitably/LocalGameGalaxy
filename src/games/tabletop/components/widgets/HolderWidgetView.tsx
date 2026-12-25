import React from 'react';
import { alpha, Box, Typography, Chip } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { HolderWidget } from '../../logic/types';
import { transitionOf } from '../../../../lib/motion';
import { useAssetUrl } from '../../hooks/useAssetUrls';
import { darkTokens, onFelt } from '../../../../lib/themeTokens';

interface HolderWidgetViewProps {
  widget: HolderWidget;
  isHovered?: boolean;
}

/** Memoised (#684): a drag re-renders the surface every pointer move, not every holder. */
export const HolderWidgetView = React.memo(function HolderWidgetView({
  widget,
  isHovered,
}: HolderWidgetViewProps) {
  const { t } = useTranslation();
  const isHand = Boolean(widget.isHand);
  const childCount = widget.childIds?.length || 0;
  const isCheckerboard =
    widget.id === 'board' ||
    widget.label?.toLowerCase().includes('schachbrett') ||
    widget.label?.toLowerCase().includes('checker');
  const rot = widget.rotation || 0;
  const image = useAssetUrl(widget.image);

  if (widget.image) {
    return (
      <Box
        data-widget-id={widget.id}
        style={{ left: widget.x, top: widget.y }}
        sx={{
          position: 'absolute',
          width: widget.width,
          height: widget.height,
          zIndex: widget.zIndex,
          transform: rot ? `rotate(${rot}deg)` : undefined,
          userSelect: 'none',
          pointerEvents: 'none',
        }}
      >
        <Box
          component="img"
          src={image}
          alt={widget.label || t('games.tabletop.image_holder')}
          sx={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </Box>
    );
  }

  const isTransparent = widget.customCss?.includes('transparent') || false;
  const showText = !widget.hasPileChild && !isTransparent;
  const showDropPrompt =
    !isHand &&
    childCount === 0 &&
    !widget.hasPileChild &&
    (!widget.label || widget.label === 'Ablage');

  return (
    <Box
      data-widget-id={widget.id}
      style={{ left: widget.x, top: widget.y }}
      sx={{
        position: 'absolute',
        width: widget.width,
        height: widget.height,
        zIndex: widget.zIndex,
        transform: rot ? `rotate(${rot}deg)` : undefined,
        borderRadius: widget.clipPath ? 0 : isCheckerboard ? 0 : 2.5,
        clipPath: widget.clipPath,
        border: isCheckerboard
          ? '8px solid #3e2723'
          : widget.clipPath
            ? 'none'
            : widget.hasPileChild || isTransparent
              ? '1px solid rgba(0,0,0,0.3)'
              : '2px dashed',
        borderColor: isHovered
          ? 'primary.main'
          : isCheckerboard
            ? '#3e2723'
            : widget.hasPileChild || isTransparent
              ? 'rgba(0,0,0,0.25)'
              : isHand
                ? 'rgba(255, 255, 255, 0.25)'
                : 'rgba(255, 255, 255, 0.4)',
        bgcolor: isHovered
          ? widget.clipPath
            ? 'rgba(76, 175, 80, 0.35)'
            : 'rgba(25, 118, 210, 0.15)'
          : isCheckerboard
            ? '#5d4037'
            : widget.hasPileChild
              ? 'rgba(0, 0, 0, 0.2)'
              : isTransparent
                ? 'rgba(255, 255, 255, 0.02)'
                : isHand
                  ? 'rgba(0, 0, 0, 0.25)'
                  : 'rgba(0, 0, 0, 0.15)',
        // Drop target: an accent ring. The felt stays dark, so the dark accent in both themes.
        // A clipped shape cuts an outline off and keeps its fill as the signal.
        outline: isHovered ? `3px solid ${darkTokens.accent.main}` : 'none',
        outlineOffset: -3,
        boxShadow: isCheckerboard ? '0 12px 28px rgba(0,0,0,0.6)' : 'none',
        p: isCheckerboard ? 0 : 1,
        display: isCheckerboard ? 'grid' : 'flex',
        gridTemplateColumns: isCheckerboard ? 'repeat(8, 1fr)' : undefined,
        gridTemplateRows: isCheckerboard ? 'repeat(8, 1fr)' : undefined,
        flexDirection: isCheckerboard ? undefined : 'column',
        alignItems: isCheckerboard ? undefined : 'center',
        justifyContent: isCheckerboard ? undefined : 'space-between',
        userSelect: 'none',
        pointerEvents: 'none',
        overflow: 'hidden',
        transition: transitionOf(['outline-color', 'box-shadow', 'background-color', 'opacity']),
      }}
    >
      {isCheckerboard ? (
        Array.from({ length: 64 }).map((_, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const isDark = (row + col) % 2 === 1;
          return (
            <Box
              key={idx}
              sx={{
                bgcolor: isDark ? '#4e342e' : '#d7ccc8',
                border: '0.5px solid rgba(0,0,0,0.05)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'flex-start',
                p: 0.3,
              }}
            >
              {col === 0 && (
                <Typography
                  sx={{
                    fontSize: '0.75rem',
                    color: isDark ? '#d7ccc8' : '#4e342e',
                    fontWeight: 700,
                    lineHeight: 1,
                  }}
                >
                  {8 - row}
                </Typography>
              )}
            </Box>
          );
        })
      ) : (
        <>
          {showText && (
            <Box display="flex" justifyContent="space-between" width="100%" alignItems="center">
              <Typography
                variant="caption"
                fontWeight={600}
                sx={{ color: onFelt, letterSpacing: 0.5 }}
              >
                {widget.label || (isHand ? t('games.tabletop.hand') : t('games.tabletop.discard'))}
              </Typography>

              {isHand && (
                <Chip
                  size="small"
                  label={t('games.tabletop.cardCount', { count: childCount })}
                  sx={{
                    height: 20,
                    fontSize: '0.75rem',
                    bgcolor: (theme) => alpha(theme.palette.text.primary, 0.15),
                    color: 'text.primary',
                  }}
                />
              )}
            </Box>
          )}

          {/* If it is a hand on the shared TV board, display concealed card backs */}
          {isHand && childCount > 0 && (
            <Box display="flex" gap={-1.5} alignItems="center" justifyContent="center" height="70%">
              {Array.from({ length: Math.min(childCount, 8) }).map((_, idx) => (
                <Box
                  key={idx}
                  sx={{
                    width: 38,
                    height: 56,
                    borderRadius: 1,
                    bgcolor: 'secondary.main',
                    border: (theme) => `1.5px solid ${alpha(theme.palette.text.primary, 0.6)}`,
                    boxShadow: 2,
                    transform: `rotate(${(idx - Math.min(childCount, 8) / 2) * 5}deg)`,
                    ml: idx > 0 ? -2.5 : 0,
                  }}
                />
              ))}
            </Box>
          )}

          {showDropPrompt && (
            <Typography variant="caption" sx={{ color: onFelt, fontStyle: 'italic' }}>
              {t('games.tabletop.dropHere')}
            </Typography>
          )}
        </>
      )}
    </Box>
  );
});
