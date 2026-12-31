import React, { useEffect } from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { CardWidget } from '../../logic/types';
import { useCardSwipe } from '../../hooks/useCardSwipe';
import { PlayingCardFace } from '../widgets/PlayingCardFace';
import { clickableProps } from '../../../../lib/a11y';
import { vibrate } from '../../../../lib/haptics';
import { KEEP_CARD_COLORS } from '../../../../lib/themeForcedColors';

export const CONTROLLER_CARD_W = 80;
const CONTROLLER_CARD_H = 125;

interface HandCardItemProps {
  card: CardWidget;
  isSelected?: boolean;
  onSelect: (cardId: string) => void;
  onFlick: (cardId: string) => void;
  /** The card is being swiped up (the dock shows the hint). */
  onSwiping: (swiping: boolean) => void;
}

export const HandCardItem: React.FC<HandCardItemProps> = ({
  card,
  isSelected = false,
  onSelect,
  onFlick,
  onSwiping,
}) => {
  const { t } = useTranslation();
  const { offsetY, isDragging, tap, handlers } = useCardSwipe(
    () => onSelect(card.id),
    () => {
      vibrate(25);
      onFlick(card.id);
    },
  );
  const swiping = offsetY < -30;
  useEffect(() => {
    if (!swiping) return;
    onSwiping(true);
    return () => onSwiping(false);
  }, [swiping, onSwiping]);

  const { type, value } = card.frontContent;
  const name =
    card.faceUp === false
      ? t('games.tabletop.cardBack')
      : card.label || (type === 'text' && value) || t('games.tabletop.cardFront');

  return (
    <Box
      {...clickableProps(tap)}
      {...handlers}
      aria-label={name}
      aria-pressed={isSelected}
      sx={{
        width: CONTROLLER_CARD_W,
        height: CONTROLLER_CARD_H,
        flexShrink: 0,
        borderRadius: 3,
        bgcolor: 'common.white',
        color: 'common.black',
        boxShadow: isSelected ? 8 : isDragging ? 6 : 3,
        border: '2px solid',
        borderColor: isSelected ? 'primary.main' : 'rgba(0,0,0,0.12)',
        cursor: 'grab',
        // Sideways scrolls the hand, up and down belong to the card.
        touchAction: 'pan-x',
        pointerEvents: 'auto',
        userSelect: 'none',
        transition: isDragging ? 'none' : 'transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)',
        transform: `translateY(${offsetY}px) ${isSelected ? 'translateY(-16px) scale(1.05)' : ''}`,
        overflow: 'hidden',
        boxSizing: 'border-box',
        ...KEEP_CARD_COLORS,
      }}
    >
      <PlayingCardFace
        frontContent={card.frontContent}
        backContent={card.backContent}
        isFaceUp={card.faceUp !== false}
        label={card.label}
        width={CONTROLLER_CARD_W}
        height={CONTROLLER_CARD_H}
      />
    </Box>
  );
};
