import React from 'react';
import { Box, Chip, Stack } from '@mui/material';
import AutoStoriesRoundedIcon from '@mui/icons-material/AutoStoriesRounded';
import { useTranslation } from 'react-i18next';
import type { GarticGameState } from '../types';
import { AlbumRevealControls } from './AlbumRevealControls';
import { AlbumStepCard } from './AlbumStepCard';
import { useAlbumReveal } from './useAlbumReveal';

interface GarticAlbumRevealProps {
  state: GarticGameState;
  isHost?: boolean;
  onRevealStateChange?: (bookIndex: number, stepIndex: number) => void;
  onRestartGame: () => void;
}

/** Keeps the open album's chip visible when the chip row scrolls sideways. */
const keepInView = (chip: HTMLElement | null) =>
  chip?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });

export const GarticAlbumReveal: React.FC<GarticAlbumRevealProps> = ({
  state,
  isHost = false,
  onRevealStateChange,
  onRestartGame,
}) => {
  const { t } = useTranslation();
  const {
    scrollContainerRef,
    bottomAnchorRef,
    currentBook,
    bookIndex,
    revealedStepsCount,
    totalSteps,
    isBookFullyRevealed,
    hasNextBook,
    handleNextStep,
    handlePrevStep,
    handleSelectBook,
  } = useAlbumReveal({ state, isHost, onRevealStateChange });
  if (!currentBook) return null;

  const visibleSteps = currentBook.steps.slice(0, revealedStepsCount);

  return (
    <Box
      sx={{
        flexGrow: 1,
        minHeight: 0,
        maxWidth: 720,
        mx: 'auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* One compact row: the albums as chips, the open one carries the title (#880). */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={0.75}
        sx={{ flexShrink: 0, overflowX: 'auto', px: { xs: 0.5, sm: 2.5 }, py: 0.5 }}
      >
        <AutoStoriesRoundedIcon color="secondary" fontSize="small" />
        {state.books.map((b, idx) => (
          <Chip
            key={b.ownerId}
            ref={idx === bookIndex ? keepInView : undefined}
            label={
              idx === bookIndex
                ? t('guessart.albumOf', {
                    name: b.ownerName,
                    defaultValue: `Album von ${b.ownerName}`,
                  })
                : b.ownerName
            }
            size="small"
            color={idx === bookIndex ? 'secondary' : 'default'}
            variant={idx === bookIndex ? 'filled' : 'outlined'}
            onClick={isHost ? () => handleSelectBook(idx) : undefined}
            sx={{ fontWeight: 700, flexShrink: 0, cursor: isHost ? 'pointer' : 'default' }}
          />
        ))}
      </Stack>

      <Box
        ref={scrollContainerRef}
        data-testid="album-scroll"
        sx={{
          flexGrow: 1,
          minHeight: 0,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          scrollBehavior: 'smooth',
          px: { xs: 0.5, sm: 2.5 },
          pb: 1,
        }}
      >
        <Stack spacing={{ xs: 1, sm: 2 }}>
          {visibleSteps.map((step, idx) => (
            <AlbumStepCard
              key={`${currentBook.ownerId}-step-${idx}`}
              step={step}
              isInitial={idx === 0}
            />
          ))}
        </Stack>

        {/* Auto-scroll anchor below the newest step */}
        <div ref={bottomAnchorRef} style={{ height: 1 }} />
      </Box>

      <AlbumRevealControls
        isHost={isHost}
        bookIndex={bookIndex}
        revealedStepsCount={revealedStepsCount}
        totalSteps={totalSteps}
        isBookFullyRevealed={isBookFullyRevealed}
        hasNextBook={hasNextBook}
        onPrev={handlePrevStep}
        onNext={handleNextStep}
        onRestartGame={onRestartGame}
      />
    </Box>
  );
};
