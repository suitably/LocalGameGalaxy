import React from 'react';
import { Box, Paper } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import StarIcon from '@mui/icons-material/StarRounded';
import { useTranslation } from 'react-i18next';
import type { RowColor, RowState, SheetRowDefinition, QwixxSheetType } from '../logic/types';
import { getLockNumbers, hasLockBonus } from '../logic/qwixxReducer';
import { buildRowSegments, isCellClickable, splitSegmentsIntoLines } from '../logic/rowLayout';
import { isMultiColourRow, rowLabel } from './cellLabel';
import { QwixxCell } from './QwixxCell';
import { QwixxLockButton } from './QwixxLockButton';
import { getRowTone } from './rowTone';
import { useIsPhone, useIsShortLandscape } from '../../../hooks/useBreakpoint';
import { KEEP_COLORS } from '../../../lib/themeForcedColors';

interface QwixxRowProps {
  color: RowColor;
  rowDef: SheetRowDefinition;
  rowState: RowState;
  sheetType?: QwixxSheetType;
  onCrossNumber: (color: RowColor, number: number, isBonusRow?: boolean, rowId?: string) => void;
  onLockRow: (color: RowColor) => void;
  onUnlockRow: (color: RowColor) => void;
  disabled?: boolean;
  highlightedNumbers?: number[];
  /** Sheet has many rows (bonus rows): use 40px cells on phones so it fits the screen. */
  dense?: boolean;
}

/**
 * Phones (<600px): slots share the row width (max 48px) and stay 48px tall. Rows longer than
 * ONE_LINE_MAX_SLOTS (Longo: 15 numbers) wrap into two lines so slots do not get too narrow.
 * Phone slot height: two-line rows (Longo) and dense sheets (bonus rows, Big Points) 36px, else
 * 48px, so the whole sheet with dice and score fits one phone screen. Cells keep a 48px hit area.
 */
const phoneSlotHeight = (twoLines: boolean, dense: boolean) => (twoLines || dense ? 36 : 48);
const slotSize = (phoneHeight: number, compact: boolean, dense: boolean) =>
  compact
    ? {
        flex: 1,
        minWidth: 0,
        maxWidth: 40,
        height: dense ? DENSE_COMPACT_SLOT_HEIGHT : COMPACT_SLOT_HEIGHT,
      }
    : {
        flex: { xs: 1, sm: 'none' },
        minWidth: 0,
        width: { xs: 'auto', sm: 38, md: 46 },
        maxWidth: { xs: 48, sm: 'none' },
        height: { xs: phoneHeight, sm: 40, md: 48 },
      };
const ONE_LINE_MAX_SLOTS = 12;
/** Phone held sideways (844x390): slots shrink so the four rows fit the height. */
const COMPACT_SLOT_HEIGHT = 32;
/** Sheets with bonus rows (six rows) sideways: smallest tappable slot, the rest scrolls. */
const DENSE_COMPACT_SLOT_HEIGHT = 28;

export const QwixxRow: React.FC<QwixxRowProps> = ({
  color,
  rowDef,
  rowState,
  sheetType,
  onCrossNumber,
  onLockRow,
  onUnlockRow,
  disabled = false,
  highlightedNumbers,
  dense: denseSheet = false,
}) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const isBonusRow = !!rowDef.isBonusRow;
  const isMulti = isMultiColourRow(rowDef);
  const hasModifier = rowDef.cells.some((c) => !!c.bonusEffect || !!c.isDouble || !!c.chainId);
  const lockNumbers = getLockNumbers(rowDef);
  // Unlocked again after crossing the lock number: tapping the lock still earns the bonus.
  const canLock =
    !isBonusRow &&
    !rowState.isLocked &&
    hasLockBonus(rowDef, { ...rowState, isLocked: true }, sheetType);
  const isPhone = useIsPhone();
  const compact = useIsShortLandscape();
  const twoLines = isPhone && rowDef.cells.length + 1 > ONE_LINE_MAX_SLOTS;
  const allSegments = buildRowSegments(rowDef);
  const phoneHeight = phoneSlotHeight(twoLines, denseSheet);
  const lines = twoLines ? splitSegmentsIntoLines(allSegments) : [allSegments];
  const pad = compact ? 0.5 : { xs: twoLines ? 0.5 : 0.75, sm: 1.25 };
  const modifierPad = compact ? 1.1 : { xs: 1.2, sm: 1.5 };

  let background: string = getRowTone(theme, color).fill;
  let border = `2px solid ${background}`;
  if (isBonusRow) {
    background = theme.palette.background.paper;
    border = `2px solid ${theme.palette.primary.main}`;
  } else if (isMulti) {
    background = theme.palette.background.paper;
    border = `2px solid ${alpha(theme.palette.text.primary, 0.2)}`;
  }

  return (
    <Paper
      role="group"
      aria-label={rowLabel(t, rowDef)}
      elevation={0}
      sx={{
        bgcolor: background,
        border,
        borderRadius: 3,
        p: isMulti ? 0 : pad,
        pt: hasModifier ? modifierPad : isMulti ? 0 : pad,
        display: 'flex',
        alignItems: 'stretch',
        opacity: rowState.isLocked ? 0.75 : 1,
        overflow: 'visible',
        position: 'relative',
        ...KEEP_COLORS,
      }}
    >
      <Box sx={{ display: 'flex', flex: 1, flexDirection: 'column', gap: { xs: '3px', sm: 0 } }}>
        {lines.map((segments, lineIdx) => (
          <Box key={lineIdx} sx={{ display: 'flex', alignItems: 'stretch' }}>
            {segments.map((seg, segIdx) => {
              const tone = getRowTone(theme, seg.color);
              const isFirst = segIdx === 0;
              const isLastSeg = segIdx === segments.length - 1;
              const radius = (edge: boolean) => (isMulti && edge ? 10 : 0);

              return (
                <Box
                  key={segIdx}
                  sx={{
                    bgcolor: isMulti ? tone.fill : 'transparent',
                    p: isMulti ? { xs: 0.6, sm: 1 } : 0,
                    pt: isMulti ? (hasModifier ? modifierPad : { xs: 0.6, sm: 1 }) : 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: { xs: '2px', sm: 0.8 },
                    flex: isMulti ? seg.cells.length + (seg.isLastSegment ? 1 : 0) : 1,
                    justifyContent: 'space-around',
                    borderRight:
                      isMulti && !isLastSeg
                        ? `1.5px solid ${alpha(theme.palette.piece.contrastText, 0.4)}`
                        : 'none',
                    borderTopLeftRadius: radius(isFirst),
                    borderBottomLeftRadius: radius(isFirst),
                    borderTopRightRadius: radius(isLastSeg),
                    borderBottomRightRadius: radius(isLastSeg),
                  }}
                >
                  {seg.cells.map((cell) => {
                    const num = cell.number;
                    const isCrossed = rowState.crossed.includes(num);
                    return (
                      <QwixxCell
                        key={`${rowDef.id}-${num}`}
                        cell={cell}
                        color={seg.color}
                        chainKey={cell.chainId ? `${rowDef.id}-${num}` : undefined}
                        target={`qwixx.cell.${rowDef.id}.${num}`}
                        isCrossed={isCrossed}
                        isSubCrossed={!!rowState.subCrossed?.includes(num)}
                        isClickable={isCellClickable(cell, rowDef, rowState, sheetType)}
                        disabled={disabled || rowState.isLocked}
                        isHighlighted={!isCrossed && !!highlightedNumbers?.includes(num)}
                        isLastNumber={lockNumbers.includes(num)}
                        isBonusRow={isBonusRow}
                        phoneHeight={phoneHeight}
                        compact={compact}
                        onTap={() => onCrossNumber(color, num, isBonusRow, rowDef.id)}
                      />
                    );
                  })}

                  {seg.isLastSegment && !isBonusRow && (
                    <QwixxLockButton
                      color={seg.color}
                      isLocked={rowState.isLocked}
                      hasBonus={hasLockBonus(rowDef, rowState, sheetType)}
                      disabled={disabled}
                      phoneHeight={phoneHeight}
                      compact={compact}
                      canLock={canLock}
                      onLock={() => onLockRow(color)}
                      onUnlock={() => onUnlockRow(color)}
                    />
                  )}

                  {/* Keeps bonus rows vertically aligned with the lock button column above */}
                  {seg.isLastSegment && isBonusRow && (
                    <Box
                      sx={{
                        ...slotSize(phoneHeight, compact, denseSheet),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: 0.85,
                      }}
                    >
                      <StarIcon
                        sx={{ fontSize: { xs: '1.1rem', sm: '1.4rem' }, color: 'primary.main' }}
                      />
                    </Box>
                  )}
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>
    </Paper>
  );
};
