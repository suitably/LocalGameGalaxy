/**
 * Overlapping, slightly arced hand of cards for the dock [ID: GAME-TABLETOP-HAND-FAN]
 *
 * Mobile pattern (Hearthstone, Balatro): the whole hand fits the dock width by overlapping;
 * a tap zooms a card, a drag plays it onto the table. Very large hands scroll sideways.
 */
import React from 'react';
import { Box } from '@mui/material';
import type { CardWidget } from '../../logic/types';
import { fanLayout, type HandSlotItem } from '../../logic/handFan';
import { useElementWidth } from '../../hooks/useElementWidth';
import { HandCardItem, CARD_W, CARD_H } from './HandCardItem';
import { onHover } from '../../../../lib/hover';
import { currentTextScale } from '../../../../lib/textSize';

/** Arc depth; keeps the fan inside the 156 px dock. */
const MAX_DROP = 6;
/** Strip of a covered card that shows its corner index, px at standard text size. */
const INDEX_STRIP = 22;

interface HandFanProps {
  slots: HandSlotItem[];
  onCardPointerDown: (e: React.PointerEvent, card: CardWidget) => void;
}

export const HandFan: React.FC<HandFanProps> = ({ slots, onCardPointerDown }) => {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const fan = fanLayout(slots.length, width - 8, CARD_W, {
    minStep: Math.round(INDEX_STRIP * currentTextScale()),
    maxDrop: MAX_DROP,
  });

  return (
    <Box
      ref={ref}
      sx={{
        flex: 1,
        minWidth: 0,
        overflowX: fan.overflow ? 'auto' : 'visible',
        overflowY: fan.overflow ? 'hidden' : 'visible',
        display: 'flex',
        justifyContent: fan.overflow ? 'flex-start' : 'center',
        alignItems: 'flex-start',
        '&::-webkit-scrollbar': { height: 4 },
      }}
    >
      <Box
        sx={{ position: 'relative', width: fan.width, height: CARD_H + MAX_DROP, flexShrink: 0 }}
      >
        {slots.map((slot, i) => {
          const pos = fan.slots[i];
          return (
            <Box
              key={slot.key}
              data-testid="hand-fan-card"
              sx={{
                position: 'absolute',
                left: pos.x,
                top: pos.drop,
                zIndex: i + 1,
                transform: `rotate(${pos.rotate}deg)`,
                transformOrigin: '50% 120%',
                transition: 'left 0.18s ease, top 0.18s ease, transform 0.18s ease',
                '&:focus-within': { zIndex: 100 },
                ...onHover({ zIndex: 100 }),
              }}
            >
              <HandCardItem
                card={slot.card}
                count={slot.count}
                onPointerDown={(e) => onCardPointerDown(e, slot.card)}
              />
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};
