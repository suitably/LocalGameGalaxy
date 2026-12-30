import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { QwixxRow } from './QwixxRow';
import { QwixxScoreSummary } from './QwixxScoreSummary';
import { QwixxChainOverlay } from './QwixxChainOverlay';
import { QwixxBonusLegend } from './QwixxBonusLegend';
import { PieceDot } from './PieceDot';
import type { PlayerSheet, RowColor, RowState } from '../logic/types';
import { getSheetDefinition, getSheetRows } from '../logic/sheetDefinitions';
import { useIsShortLandscape } from '../../../hooks/useBreakpoint';

interface QwixxSheetProps {
  sheet: PlayerSheet;
  onCrossNumber: (color: RowColor, number: number, isBonusRow?: boolean, rowId?: string) => void;
  onLockRow: (color: RowColor) => void;
  onUnlockRow: (color: RowColor) => void;
  onAddMiss: () => void;
  onRemoveMiss: () => void;
  readOnly?: boolean;
  highlightedNumbers?: Partial<Record<RowColor, number[]>> | null;
  /** Sheet name / random chips, shown in the score panel's top line. */
  sheetChips?: React.ReactNode;
  /** Phone held sideways: shown in a column beside the rows and score panel. */
  aside?: React.ReactNode;
}

const EMPTY_ROW: RowState = { crossed: [], isLocked: false };
const GAP = { xs: 0.75, sm: 1.5 };
const BOTTOM_PAD = 24; // GameLayout container bottom padding (sm: py 3)

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/** Height from the element's top edge to the bottom of its scroll parent (no page scroll). */
function useHeightToViewportBottom(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    if (!active) return undefined;
    const measure = () => {
      const el = ref.current;
      const parent = scrollParent(el);
      if (!el || !parent) return;
      const top = el.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      setHeight(
        Math.max(160, Math.floor(parent.clientHeight - top - parent.scrollTop - BOTTOM_PAD)),
      );
    };
    measure();
    // Content above the sheet (table bar, fonts) can still settle after the first layout.
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    };
  }, [active]);
  return [ref, active ? height : undefined] as const;
}

export const QwixxSheet: React.FC<QwixxSheetProps> = ({
  sheet,
  onCrossNumber,
  onLockRow,
  onUnlockRow,
  onAddMiss,
  onRemoveMiss,
  readOnly = false,
  highlightedNumbers = null,
  sheetChips,
  aside,
}) => {
  const sideBySide = useIsShortLandscape();
  const { t } = useTranslation();
  const rowsContainerRef = useRef<HTMLDivElement>(null);
  const [fillRef, fillHeight] = useHeightToViewportBottom(sideBySide);
  const sheetDef = getSheetDefinition(sheet.sheetType || 'classic');
  const rows = getSheetRows(sheet.sheetType || 'classic', sheet.presetIndex, sheet.customRows);
  // Sheets with bonus rows have six rows: compact cells on phones so they fit the screen.
  const dense = !!sheetDef.hasBonusRows || (sideBySide && sheet.sheetType === 'bonus');
  const rowHandlers = {
    sheetType: sheet.sheetType,
    onCrossNumber,
    onLockRow,
    onUnlockRow,
    dense,
  };

  const renderBonusRow = (index: number) => {
    // A bonus row sits below the 2nd (red-yellow) and 4th (green-blue) row.
    const slot = index === 1 ? 0 : index === 3 ? 1 : -1;
    const bonusDef = slot >= 0 ? sheetDef.bonusRows?.[slot] : undefined;
    if (!sheetDef.hasBonusRows || !bonusDef || !sheet.bonusRows) return null;
    const isRedYellow = slot === 0;

    return (
      <Box sx={{ my: { xs: 0, sm: 0.25 } }}>
        <Typography
          variant="caption"
          sx={{
            color: 'text.primary',
            fontWeight: 'bold',
            px: 1,
            lineHeight: { xs: 1.5, sm: 1.66 },
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          <PieceDot color={isRedYellow ? 'red' : 'green'} />
          <PieceDot color={isRedYellow ? 'yellow' : 'blue'} />
          {isRedYellow ? t('games.qwixx.bonus_red_yellow') : t('games.qwixx.bonus_green_blue')}
        </Typography>
        <QwixxRow
          color={isRedYellow ? 'red' : 'green'}
          rowDef={bonusDef}
          rowState={
            (isRedYellow ? sheet.bonusRows.bonus_red_yellow : sheet.bonusRows.bonus_green_blue) ||
            EMPTY_ROW
          }
          disabled={readOnly}
          {...rowHandlers}
        />
      </Box>
    );
  };

  const gap = sideBySide ? 0.75 : GAP;
  const summary = (
    <QwixxScoreSummary
      sheet={sheet}
      onAddMiss={onAddMiss}
      onRemoveMiss={onRemoveMiss}
      disabled={readOnly}
      sheetChips={sheetChips}
      compact={sideBySide}
    />
  );

  return (
    <Box
      ref={fillRef}
      data-print-flow={sideBySide || undefined}
      sx={{
        display: 'flex',
        flexDirection: sideBySide ? 'row' : 'column',
        gap,
        height: fillHeight,
      }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap, flex: 1, minWidth: 0 }}>
        <Box
          ref={rowsContainerRef}
          sx={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap,
            // Sideways: rows that do not fit scroll here, dice and score stay in view.
            ...(sideBySide && {
              flex: '0 1 auto',
              minHeight: 0,
              overflowY: 'auto',
              '@media print': { overflowY: 'visible' },
            }),
          }}
        >
          {sheet.sheetType === 'connected_chains' && (
            <QwixxChainOverlay containerRef={rowsContainerRef} />
          )}

          {rows.slice(0, 4).map((rowDef, index) => (
            <React.Fragment key={rowDef.id}>
              <QwixxRow
                color={rowDef.defaultColor}
                rowDef={rowDef}
                rowState={sheet[rowDef.defaultColor]}
                disabled={readOnly}
                highlightedNumbers={highlightedNumbers?.[rowDef.defaultColor]}
                {...rowHandlers}
              />
              {renderBonusRow(index)}
            </React.Fragment>
          ))}
          {sheet.sheetType === 'bonus' && <QwixxBonusLegend shields={sheet.shields} />}
        </Box>

        <Box sx={{ flexShrink: 0 }}>{summary}</Box>
      </Box>
      {sideBySide && aside && (
        <Box sx={{ width: 200, flexShrink: 0, minHeight: 0, overflowY: 'auto' }}>{aside}</Box>
      )}
    </Box>
  );
};
