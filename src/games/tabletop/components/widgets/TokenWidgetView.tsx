import React, { useState, useEffect } from 'react';
import { alpha, Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { TokenWidget } from '../../logic/types';
import { recolorSvgDataUri, fetchAndRecolorSvg } from '../../logic/svgColorUtils';
import { useAssetUrl } from '../../hooks/useAssetUrls';

/** No `transform` on a flat, resting token: each one would add a compositor node (#684). */
const liftTransform = (rot: number, lifted: boolean | undefined, scale: number) =>
  rot || lifted ? `rotate(${rot}deg)${lifted ? ` scale(${scale})` : ''}` : undefined;

interface TokenWidgetViewProps {
  widget: TokenWidget;
  isDragging?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
}

export const TokenWidgetView: React.FC<TokenWidgetViewProps> = ({
  widget,
  isDragging,
  onDoubleClick,
  onPointerDown,
}) => {
  const { t } = useTranslation();
  const isCircle = widget.shape === 'circle' || !widget.shape;
  const isChip = Boolean(widget.subText !== undefined && widget.label);
  const rot = widget.rotation || 0;
  const cachedImage = useAssetUrl(widget.image);

  const [recoloredSrc, setRecoloredSrc] = useState<string | undefined>(() => {
    if (!widget.image || !widget.color) return widget.image;
    if (widget.image.startsWith('data:image/svg+xml')) {
      return recolorSvgDataUri(widget.image, widget.color) || widget.image;
    }
    return widget.image;
  });

  useEffect(() => {
    if (!widget.image || !widget.color) return;
    const isSvg =
      widget.image.startsWith('data:image/svg+xml') || widget.image.toLowerCase().includes('.svg');
    if (!isSvg) return;

    let cancelled = false;
    fetchAndRecolorSvg(widget.image, widget.color).then((src) => {
      if (!cancelled) setRecoloredSrc(src);
    });
    return () => {
      cancelled = true;
    };
  }, [widget.image, widget.color]);

  // Render Image Token (e.g. Robber, custom meeples, pieces, board)
  if (widget.image) {
    const isPinned = widget.pinned || widget.movable === false;
    const isBoard = isPinned && widget.shape === 'rectangle';

    return (
      <Box
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        style={{ left: widget.x, top: widget.y }}
        sx={{
          position: 'absolute',
          width: widget.width,
          height: widget.height,
          zIndex: widget.zIndex + (isDragging ? 100 : 0),
          cursor: isPinned ? 'inherit' : 'grab',
          touchAction: 'none',
          userSelect: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: rot
            ? `rotate(${rot}deg) ${isDragging ? 'scale(1.15)' : ''}`
            : isDragging
              ? 'scale(1.15)'
              : undefined,
          filter: isDragging
            ? 'drop-shadow(0 6px 10px rgba(0,0,0,0.5))'
            : isBoard
              ? undefined
              : 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))',
          boxShadow: isBoard ? '0 10px 30px rgba(0,0,0,0.6)' : undefined,
          borderRadius: isBoard ? 1.5 : undefined,
          overflow: isBoard ? 'hidden' : undefined,
          transition: isDragging ? 'none' : 'filter 0.2s, transform 0.15s ease',
        }}
      >
        <Box
          component="img"
          src={recoloredSrc && recoloredSrc !== widget.image ? recoloredSrc : cachedImage}
          alt={widget.label || t('games.tabletop.image_token')}
          sx={{
            width: '100%',
            height: '100%',
            objectFit: widget.imageFit
              ? widget.imageFit === 'fill'
                ? 'fill'
                : 'cover'
              : isBoard
                ? 'cover'
                : 'contain',
            objectPosition: widget.imageFit === 'atlas-front' ? '7% 0' : undefined,
            display: 'block',
            pointerEvents: 'none',
          }}
        />
      </Box>
    );
  }

  // Render Catan-style Number Chip
  if (isChip) {
    return (
      <Box
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        style={{ left: widget.x, top: widget.y }}
        sx={{
          position: 'absolute',
          width: widget.width,
          height: widget.height,
          zIndex: widget.zIndex + (isDragging ? 100 : 0),
          borderRadius: '50%',
          bgcolor: widget.color || '#ECCCA0',
          boxShadow: isDragging ? '0 8px 16px rgba(0,0,0,0.5)' : '2px 2px 4px rgba(0,0,0,0.4)',
          border: '1.5px solid rgba(0,0,0,0.2)',
          cursor: 'grab',
          touchAction: 'none',
          userSelect: 'none',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          transform: liftTransform(rot, isDragging, 1.15),
          transition: isDragging ? 'none' : 'box-shadow 0.2s, transform 0.15s ease',
        }}
      >
        <Typography
          sx={{
            fontSize: '1.2rem',
            fontWeight: 800,
            lineHeight: 1,
            color: widget.textColor || '#3e2723',
          }}
        >
          {widget.label}
        </Typography>
        {widget.subText && (
          <Typography
            sx={{
              fontSize: '1.1rem',
              fontWeight: 800,
              lineHeight: 0.7,
              letterSpacing: 1,
              color: widget.textColor || '#3e2723',
              mt: 0.2,
            }}
          >
            {widget.subText}
          </Typography>
        )}
      </Box>
    );
  }

  // Standard Generic Token
  return (
    <Box
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      style={{ left: widget.x, top: widget.y }}
      sx={{
        position: 'absolute',
        width: widget.width,
        height: widget.height,
        zIndex: widget.zIndex + (isDragging ? 100 : 0),
        borderRadius: isCircle ? '50%' : 1.5,
        bgcolor: widget.color || '#ffb300',
        color: 'text.primary',
        boxShadow: isDragging ? 10 : 3,
        cursor: 'grab',
        touchAction: 'none',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: (theme) => `3px solid ${alpha(theme.palette.text.primary, 0.8)}`,
        transition: isDragging ? 'none' : 'box-shadow 0.2s, transform 0.15s ease',
        transform: liftTransform(rot, isDragging, 1.15),
      }}
    >
      <Box
        sx={{
          width: '74%',
          height: '74%',
          borderRadius: isCircle ? '50%' : 1,
          border: (theme) => `1.5px solid ${alpha(theme.palette.text.primary, 0.35)}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.4)',
        }}
      >
        {widget.label && (
          <Typography
            variant="caption"
            fontWeight={900}
            sx={{ textShadow: '0 1px 2px rgba(0,0,0,0.8)' }}
          >
            {widget.label}
          </Typography>
        )}
      </Box>
    </Box>
  );
};
