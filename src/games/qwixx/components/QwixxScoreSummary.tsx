import React from 'react';
import { Box, Paper, Typography, Chip } from '@mui/material';
import type { ReactNode } from 'react';
import { alpha, useTheme } from '@mui/material/styles';
import EmojiEventsIcon from '@mui/icons-material/EmojiEventsRounded';
import LocalFloristIcon from '@mui/icons-material/LocalFloristRounded';
import { useTranslation } from 'react-i18next';
import type { PlayerSheet } from '../logic/types';
import { calculateTotalScore } from '../logic/qwixxReducer';
import { getSheetRows } from '../logic/sheetDefinitions';
import { isMultiColourRow, rowLabel } from './cellLabel';
import { QwixxMissBoxes } from './QwixxMissBoxes';
import { QwixxScoreTile } from './QwixxScoreTile';

interface QwixxScoreSummaryProps {
  sheet: PlayerSheet;
  onAddMiss: () => void;
  onRemoveMiss: () => void;
  disabled?: boolean;
  /** Sheet name / random chips for the top line. */
  sheetChips?: ReactNode;
  /** Short landscape: tighter padding and gaps so the sheet fits the height. */
  compact?: boolean;
}

const Operator: React.FC<{ children: string }> = ({ children }) => (
  <Typography variant="h6" color="text.secondary" sx={{ fontSize: { xs: '1rem', sm: undefined } }}>
    {children}
  </Typography>
);

export const QwixxScoreSummary: React.FC<QwixxScoreSummaryProps> = ({
  sheet,
  onAddMiss,
  onRemoveMiss,
  disabled = false,
  sheetChips,
  compact = false,
}) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const scores = calculateTotalScore(sheet);
  const rows = getSheetRows(sheet.sheetType || 'classic', sheet.presetIndex, sheet.customRows);

  return (
    <Paper
      elevation={0}
      sx={{
        p: compact ? 1 : { xs: 1, sm: 2 },
        borderRadius: 3,
        border: '1px solid',
        borderColor: 'divider',
        mt: compact ? 0 : { xs: 0, sm: 2 },
        // Phones: compact so the whole sheet incl. score and misses fits one screen.
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 0.5 : { xs: 0.75, sm: 1.5 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 1,
        }}
      >
        {sheetChips}

        {sheet.sheetType === 'longo' && sheet.luckyNumbers && (
          <Box
            title={t('games.qwixx.lucky_numbers')}
            sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.5, sm: 0.8 }, flexShrink: 0 }}
          >
            <LocalFloristIcon sx={{ fontSize: '1.1rem', color: 'secondary.main' }} />
            <Typography
              variant="caption"
              sx={{
                color: 'text.secondary',
                fontWeight: 'bold',
                display: { xs: 'none', sm: 'inline' },
              }}
            >
              {t('games.qwixx.lucky_numbers')}:
            </Typography>
            {sheet.luckyNumbers.map((n, i) => (
              <Chip
                key={i}
                label={n}
                size="small"
                sx={{
                  bgcolor: alpha(palette.secondary.main, 0.16),
                  color: 'text.primary',
                  border: `1px solid ${palette.secondary.main}`,
                  fontWeight: 'bold',
                  height: 22,
                }}
              />
            ))}
          </Box>
        )}
      </Box>

      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: { xs: 0.75, sm: 1.5 },
        }}
      >
        <Box
          sx={{ display: 'flex', gap: { xs: 0.5, sm: 1 }, alignItems: 'center', flexWrap: 'wrap' }}
        >
          {rows.map((rowDef, i) => (
            <React.Fragment key={rowDef.id}>
              {i > 0 && <Operator>+</Operator>}
              <QwixxScoreTile
                label={rowLabel(t, rowDef)}
                value={scores[rowDef.defaultColor]}
                // A piece colour would read as "all red cells" where the row has several colours.
                color={
                  isMultiColourRow(rowDef)
                    ? palette.text.secondary
                    : palette.piece[rowDef.defaultColor]
                }
                compact={compact}
              />
            </React.Fragment>
          ))}

          {scores.stairsBonus !== undefined && (
            <>
              <Operator>+</Operator>
              <QwixxScoreTile
                label={t('games.qwixx.stairs')}
                value={scores.stairsBonus}
                color={palette.primary.main}
                minWidth={52}
                compact={compact}
                icon={<EmojiEventsIcon sx={{ fontSize: '0.85rem', color: 'primary.text' }} />}
              />
            </>
          )}

          <Operator>-</Operator>
          <QwixxScoreTile
            label={t('games.qwixx.misses')}
            value={scores.missesPenalty}
            color={palette.error.main}
            compact={compact}
          />

          <Operator>=</Operator>
          <Box
            sx={{
              p: compact ? 0.5 : { xs: 0.5, sm: 1 },
              px: compact ? 1.5 : { xs: 1.5, sm: 2 },
              borderRadius: 2,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              textAlign: 'center',
              minWidth: { xs: 52, sm: 70 },
            }}
            aria-label={t('games.qwixx.total')}
          >
            <Typography
              variant="caption"
              sx={{
                color: 'primary.contrastText',
                display: compact ? 'none' : { xs: 'none', sm: 'block' },
                fontWeight: 'bold',
              }}
            >
              {t('games.qwixx.total')}
            </Typography>
            <Typography
              variant="h5"
              sx={{
                color: 'primary.contrastText',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                fontSize: compact ? '1.25rem' : { xs: '1.25rem', sm: undefined },
                lineHeight: 1.3,
              }}
            >
              {scores.total}
            </Typography>
          </Box>
        </Box>

        <QwixxMissBoxes
          misses={sheet.misses}
          onAddMiss={onAddMiss}
          onRemoveMiss={onRemoveMiss}
          disabled={disabled}
          compact={compact}
        />
      </Box>
    </Paper>
  );
};
