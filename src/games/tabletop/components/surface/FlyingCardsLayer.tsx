import React, { useState } from 'react';
import { Box } from '@mui/material';
import type { CardWidget, TabletopWidget } from '../../logic/types';
import { isFlightLive, type FlyingCardAnimation } from '../../logic/tabletopReducer';
import { PlayingCardFace } from '../widgets/PlayingCardFace';
import { ObscuredPlaceholder } from './ObscuredPlaceholder';

interface FlyingCardsLayerProps {
  flyingCards: FlyingCardAnimation[];
  widgets: Record<string, TabletopWidget>;
  tableWidth: number;
  tableHeight: number;
  onFinishAnimation: (animationId: string) => void;
  /** Widgets in hidden zones the viewer may not see: their flight shows no face (#551). */
  obscuredIds?: ReadonlySet<string>;
}

export const FlyingCardsLayer: React.FC<FlyingCardsLayerProps> = ({
  flyingCards: flights,
  widgets,
  tableWidth,
  tableHeight,
  onFinishAnimation,
  obscuredIds,
}) => {
  const [mountedAt] = useState(() => Date.now());
  // Cards that flew while the board was not on screen (phone hand tab) are not replayed.
  const flyingCards = flights.filter((f) => isFlightLive(f, mountedAt));
  if (flyingCards.length === 0) return null;

  return (
    <>
      {flyingCards.map((f) => {
        const card = widgets[f.cardId] as CardWidget | undefined;
        const holder = widgets[f.targetHolderId];
        const hidden = obscuredIds?.has(f.cardId) || obscuredIds?.has(f.targetHolderId);
        const targetX =
          holder && holder.x > -90000 ? holder.x + holder.width / 2 - 40 : tableWidth / 2;
        const targetY =
          holder && holder.y > -90000 ? holder.y + holder.height / 2 - 60 : tableHeight / 2;

        return (
          <Box
            key={f.id}
            onAnimationEnd={() => onFinishAnimation(f.id)}
            sx={{
              position: 'absolute',
              left: targetX,
              top: targetY,
              width: 80,
              height: 120,
              borderRadius: 2,
              boxShadow: 10,
              zIndex: 999,
              animation: 'flickFlyIn 0.45s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
              '@keyframes flickFlyIn': {
                '0%': { transform: 'translateY(800px) scale(0.5) rotate(15deg)', opacity: 0 },
                '100%': { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1 },
              },
              border: '1.5px solid rgba(0,0,0,0.2)',
              overflow: 'hidden',
              bgcolor: 'text.primary',
            }}
          >
            {hidden ? (
              <ObscuredPlaceholder sx={{ width: '100%', height: '100%' }} />
            ) : (
              card && (
                <PlayingCardFace
                  frontContent={card.frontContent}
                  backContent={card.backContent}
                  isFaceUp={true}
                  label={card.label}
                  width={80}
                  height={120}
                />
              )
            )}
          </Box>
        );
      })}
    </>
  );
};
