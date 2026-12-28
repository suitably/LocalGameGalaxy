import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography, Button, IconButton, Tooltip } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import ZoomInIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutMapIcon from '@mui/icons-material/ZoomOutMapRounded';
import FlipIcon from '@mui/icons-material/FlipRounded';
import { useTranslation } from 'react-i18next';
import type { CardWidget } from '../../logic/types';
import { fanLayout } from '../../logic/handFan';
import { useElementWidth } from '../../hooks/useElementWidth';
import { CardZoomDialog, type CardZoomTarget } from '../surface/CardZoomDialog';
import { CONTROLLER_CARD_W, HandCardItem } from './HandCardItem';
import { safeBottom } from '../../../../lib/safeArea';
import { currentTextScale } from '../../../../lib/textSize';

/** Strip of a covered card that shows its corner index ("10" is the widest). */
const INDEX_STRIP = 30;
/** Room above the row: a scroll box clips, and a card swiped up must stay visible (px). */
const SWIPE_ROOM = 160;

interface CardHandDockProps {
  cards: CardWidget[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string) => void;
  onFlickCard: (cardId: string) => void;
  onPlaySelected: () => void;
  /** Turns these hand cards over: one card, or the whole hand (#924). */
  onFlipCards: (cardIds: string[]) => void;
}

export const CardHandDock: React.FC<CardHandDockProps> = ({
  cards,
  selectedCardId,
  onSelectCard,
  onFlickCard,
  onPlaySelected,
  onFlipCards,
}) => {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState<CardZoomTarget>(null);
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [swiping, setSwiping] = useState(false);
  // Overlapping fan: every card shows its corner index; a hand too long for that scrolls (#2208).
  const fan = fanLayout(cards.length, width - 32, CONTROLLER_CARD_W, {
    minStep: Math.round(INDEX_STRIP * currentTextScale()),
    maxAngle: 0,
    maxDrop: 0,
  });
  const overlap = fan.step - CONTROLLER_CARD_W;

  // A drawn card is the last one: bring it into view.
  const rowRef = useRef<HTMLDivElement>(null);
  const countRef = useRef(cards.length);
  useEffect(() => {
    const row = rowRef.current;
    if (row && cards.length > countRef.current) row.scrollLeft = row.scrollWidth;
    countRef.current = cards.length;
  }, [cards.length]);

  return (
    <Box
      ref={ref}
      sx={{
        position: 'relative',
        width: '100%',
        bgcolor: 'background.paper',
        borderTop: '1px solid',
        borderColor: 'divider',
        p: 1.5,
        pb: safeBottom(16),
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
      }}
    >
      {swiping && (
        <Typography
          variant="caption"
          sx={{
            position: 'absolute',
            bottom: '100%',
            left: '50%',
            transform: 'translate(-50%, -48px)',
            zIndex: 200,
            px: 1.5,
            py: 0.5,
            borderRadius: 2,
            boxShadow: 2,
            bgcolor: 'background.paper',
            color: 'primary.text',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {t('games.tabletop.swipe_hint')}
        </Typography>
      )}
      <Box display="flex" justifyContent="space-between" alignItems="center" gap={1}>
        <Typography variant="subtitle2" fontWeight={700} color="text.secondary">
          {t('games.tabletop.my_hand')} ({cards.length})
        </Typography>

        <Box display="flex" alignItems="center" gap={0.5}>
          {cards.length > 0 && (
            <Tooltip title={t('games.tabletop.flipHand')}>
              <IconButton
                size="small"
                onClick={() => onFlipCards(cards.map((c) => c.id))}
                aria-label={t('games.tabletop.flipHand')}
              >
                <FlipIcon />
              </IconButton>
            </Tooltip>
          )}
          {cards.length > 0 && (
            <Tooltip title={t('games.tabletop.zoomHand')}>
              <IconButton
                size="small"
                onClick={() =>
                  setZoom(
                    selectedCardId ? { kind: 'card', cardId: selectedCardId } : { kind: 'hand' },
                  )
                }
                aria-label={t('games.tabletop.zoomHand')}
              >
                {selectedCardId ? <ZoomInIcon /> : <ZoomOutMapIcon />}
              </IconButton>
            </Tooltip>
          )}
          {selectedCardId && (
            <Button
              size="small"
              variant="contained"
              color="primary"
              startIcon={<PlayArrowIcon />}
              onClick={onPlaySelected}
            >
              {t('games.tabletop.play_card')}
            </Button>
          )}
        </Box>
      </Box>

      {cards.length === 0 ? (
        <Box display="flex" justifyContent="center" alignItems="center" height={120}>
          <Typography variant="body2" color="text.secondary">
            {t('games.tabletop.no_cards_in_hand')}
          </Typography>
        </Box>
      ) : (
        <Box
          ref={rowRef}
          data-testid="hand-row"
          sx={{
            display: 'flex',
            justifyContent: fan.overflow ? 'flex-start' : 'center',
            overflowX: fan.overflow ? 'auto' : 'visible',
            overflowY: fan.overflow ? 'hidden' : 'visible',
            // The room lies over the header of the dock; only the cards take the pointer.
            pointerEvents: 'none',
            mt: `-${SWIPE_ROOM}px`,
            pt: `${SWIPE_ROOM + 20}px`,
            pb: 1,
            px: 0.5,
            WebkitOverflowScrolling: 'touch',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {cards.map((card, i) => (
            <Box
              key={card.id}
              sx={{
                ml: i > 0 ? `${overlap}px` : 0,
                position: 'relative',
                zIndex: selectedCardId === card.id ? 100 : i + 1,
                flexShrink: 0,
              }}
            >
              <HandCardItem
                card={card}
                isSelected={selectedCardId === card.id}
                onSelect={onSelectCard}
                onFlick={onFlickCard}
                onSwiping={setSwiping}
              />
            </Box>
          ))}
        </Box>
      )}

      <CardZoomDialog
        target={zoom}
        cards={cards}
        onClose={() => setZoom(null)}
        onPlay={onFlickCard}
        onFlip={(cardId) => onFlipCards([cardId])}
      />
    </Box>
  );
};
