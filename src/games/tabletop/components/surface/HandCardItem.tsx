/**
 * Single card item inside HandDockStrip [ID: GAME-TABLETOP-HAND-CARD-ITEM]
 */
import React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import ReplyIcon from '@mui/icons-material/ReplyRounded';
import { useTranslation } from 'react-i18next';
import type { CardWidget } from '../../logic/types';
import { CardFaceContent } from '../widgets/CardFaceContent';
import { onHover } from '../../../../lib/hover';
import { KEEP_CARD_COLORS, KEEP_COLORS } from '../../../../lib/themeForcedColors';

export const CARD_W = 72;
export const CARD_H = 108;

interface HandCardItemProps {
  card: CardWidget;
  count?: number;
  /** Rendered width in px (height keeps the 2:3 dock ratio); defaults to CARD_W. */
  width?: number;
  onReturnToDeck?: (cardId: string, deckId: string) => void;
  onPointerDown?: (e: React.PointerEvent) => void;
}

export const HandCardItem: React.FC<HandCardItemProps> = ({
  card,
  count,
  width = CARD_W,
  onReturnToDeck,
  onPointerDown,
}) => {
  const { t } = useTranslation();
  const showFaceObjects = Boolean(card.faceObjects && card.faceObjects.length > 0);
  const showBackFaceObjects = Boolean(
    !showFaceObjects && card.backFaceObjects && card.backFaceObjects.length > 0,
  );
  const hasClipPath = Boolean(card.clipPath);
  const isUnstyled = Boolean(
    showFaceObjects || showBackFaceObjects || hasClipPath || card.isTransparent,
  );
  // A text is laid out on a card of standard size: on a very wide or narrow card its index would
  // be too small to read here, or missing (#2255).
  const isText = !isUnstyled && card.faceUp !== false && card.frontContent.type === 'text';
  const face = isText
    ? { width: 80, height: 120 }
    : { width: card.width || 80, height: card.height || 120 };
  const height = Math.round((width * CARD_H) / CARD_W);

  return (
    <Box
      onPointerDown={onPointerDown}
      sx={{
        position: 'relative',
        width,
        height,
        flexShrink: 0,
        borderRadius: isUnstyled ? 0 : 2,
        cursor: onPointerDown ? 'grab' : 'default',
        boxShadow: isUnstyled ? 'none' : '0 4px 10px rgba(0,0,0,0.5)',
        border: isUnstyled ? 'none' : '1.5px solid rgba(255,255,255,0.25)',
        overflow: isUnstyled ? 'visible' : 'hidden',
        bgcolor: isUnstyled ? 'transparent' : '#fff',
        filter: isUnstyled ? 'drop-shadow(0 4px 10px rgba(0,0,0,0.5))' : 'none',
        touchAction: 'none',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease',
        ...onHover({
          transform: 'translateY(-4px)',
          boxShadow: isUnstyled ? 'none' : '0 8px 18px rgba(0,0,0,0.7)',
          filter: isUnstyled ? 'drop-shadow(0 8px 18px rgba(0,0,0,0.7))' : 'none',
          borderColor: 'primary.light',
        }),
        ...(isUnstyled ? KEEP_COLORS : KEEP_CARD_COLORS),
      }}
    >
      <Box
        sx={{
          ...face,
          transform: `scale(${width / face.width})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
          clipPath: card.clipPath,
        }}
      >
        <CardFaceContent card={card} isFaceUp={card.faceUp !== false} {...face} />
      </Box>

      {card.deckId && onReturnToDeck && (
        <Tooltip title={t('games.tabletop.returnToDeck')}>
          <IconButton
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              onReturnToDeck(card.id, card.deckId!);
            }}
            sx={{
              position: 'absolute',
              top: 2,
              left: 2,
              p: 0.3,
              bgcolor: 'rgba(0,0,0,0.65)',
              color: 'common.white',
              zIndex: 25,
              ...onHover({ bgcolor: 'rgba(0,0,0,0.9)' }, { bgcolor: 'rgba(0,0,0,0.65)' }),
            }}
          >
            <ReplyIcon sx={{ fontSize: 13 }} />
          </IconButton>
        </Tooltip>
      )}

      {count && count > 1 ? (
        <Box
          sx={{
            position: 'absolute',
            top: 4,
            right: 4,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            borderRadius: 3,
            px: 0.7,
            py: 0.1,
            fontSize: '0.75rem',
            fontWeight: 800,
            zIndex: 20,
            pointerEvents: 'none',
            boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
          }}
        >
          {`×${count}`}
        </Box>
      ) : null}
    </Box>
  );
};
