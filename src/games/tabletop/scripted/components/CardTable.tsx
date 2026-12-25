/**
 * The table of a scripted card game for one viewer [ID: COMP-TABLETOP-SCRIPT-TABLE]
 *
 * A seat sees the table, its hand and its buttons (phone); without a seat it is the shared
 * table for the TV: everything public, larger, no hand.
 */
import React, { useEffect } from 'react';
import { alpha, Box, Button, Chip, Stack, Typography, type SxProps } from '@mui/material';
import type { ScriptMove, ScriptView, SlotRef } from '../logic/scriptTypes';
import { playableAlone } from '../logic/selection';
import { useCardSelection } from '../hooks/useCardSelection';
import { useScriptText } from '../hooks/useScriptText';
import { HandFan } from './HandFan';
import { RoundSummaryPanel } from './RoundSummaryPanel';
import { SeatBadges } from './SeatBadges';
import { SlotGrid } from './SlotGrid';
import { TablePiles } from './TablePiles';
import { currentTextScale } from '../../../../lib/textSize';
import { useIsShortLandscape } from '../../../../hooks/useBreakpoint';
import { vibrate } from '../../../../lib/haptics';
import { safeBottomPlus } from '../../../../lib/safeArea';

interface CardTableProps {
  view: ScriptView;
  names: string[];
  helperNames?: (string | undefined)[];
  viewer: number | null;
  step: number;
  allowed: (move: ScriptMove) => boolean;
  onMove: (move: ScriptMove) => void;
  /** Shown instead of the hand on a table without a seat. */
  tableHint?: string;
}

const stackedSx: SxProps = {
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  height: '100%',
  minHeight: 0,
  // A short screen scrolls rather than cutting the hand off.
  overflowX: 'hidden',
  overflowY: 'auto',
};

/** A phone held sideways: seats, table and own cards next to each other, each scrolls (#1424). */
const sideBySideSx = (isTable: boolean): SxProps => ({
  display: 'grid',
  gridTemplateColumns: isTable
    ? 'minmax(0, 2fr) minmax(0, 3fr)'
    : 'minmax(0, 11.5rem) minmax(0, 4fr) minmax(0, 5fr)',
  gridTemplateRows: isTable ? 'minmax(0, 1fr) auto' : 'minmax(0, 1fr)',
  width: '100%',
  height: '100%',
  minHeight: 0,
});

export const CardTable: React.FC<CardTableProps> = ({
  view,
  names,
  helperNames,
  viewer,
  step,
  allowed,
  onMove,
  tableHint,
}) => {
  const text = useScriptText(names);
  const selection = useCardSelection(view, step, allowed, onMove);
  const isTable = viewer === null;
  const sideBySide = useIsShortLandscape();
  const scale = currentTextScale();
  const myTurn = viewer !== null && view.active.includes(viewer);
  const mySlots = viewer === null ? undefined : view.seats[viewer]?.slots;
  const onSlot = (ref: SlotRef) => onMove({ kind: 'slot', ...ref });

  useEffect(() => {
    if (myTurn) vibrate(40);
  }, [myTurn]);

  const actions = (
    <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center">
      {view.select !== 'none' && (
        <Button variant="contained" disabled={!selection.canPlay} onClick={selection.play}>
          {view.playLabel ? text(view.playLabel) : ''}
        </Button>
      )}
      {view.actions.map((action) => (
        <Button
          key={`${action.id}:${action.arg ?? ''}`}
          variant={action.tone === 'primary' ? 'contained' : 'outlined'}
          color={action.tone === 'danger' ? 'error' : 'primary'}
          onClick={() => onMove({ kind: 'action', id: action.id, arg: action.arg })}
        >
          {text(action.label)}
        </Button>
      ))}
    </Stack>
  );

  return (
    <Box sx={sideBySide ? sideBySideSx(isTable) : stackedSx}>
      <Box
        sx={{
          p: 1,
          flexShrink: 1,
          minHeight: 0,
          maxHeight: sideBySide ? 'none' : '40%',
          overflowY: 'auto',
          gridRow: '1 / -1',
        }}
      >
        <SeatBadges
          view={view}
          names={names}
          helperNames={helperNames}
          viewer={viewer}
          text={text}
          large={isTable}
          onSlot={isTable ? undefined : onSlot}
        />
      </Box>

      <Box
        sx={(theme) => ({
          flex: 1,
          // The status line stays visible with large text; the seats scroll first.
          minHeight: sideBySide ? 0 : 'min(11rem, 30dvh)',
          mx: 1,
          my: sideBySide ? 1 : 0,
          borderRadius: 4,
          bgcolor: alpha(theme.palette.success.main, 0.14),
          border: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'safe center',
          gap: 1,
          p: 1.5,
          overflowY: 'auto',
        })}
      >
        {view.info.length > 0 && (
          <Stack direction="row" gap={0.75} flexWrap="wrap" justifyContent="center">
            {view.info.map((item, i) => (
              <Chip
                key={i}
                label={text(item)}
                size={isTable ? 'medium' : 'small'}
                color="primary"
              />
            ))}
          </Stack>
        )}
        {view.summary ? (
          <RoundSummaryPanel summary={view.summary} names={names} text={text} large={isTable} />
        ) : (
          <TablePiles
            piles={view.piles}
            names={names}
            targets={view.targets}
            target={selection.sel.target}
            onTarget={selection.tapTarget}
            text={text}
            cardWidth={Math.round((isTable ? 104 : 64) * scale)}
          />
        )}
        {myTurn && !view.summary && <Chip color="primary" label={text({ key: 'yourTurn' })} />}
        <Typography
          role="status"
          aria-live="polite"
          textAlign="center"
          fontWeight={800}
          sx={{ fontSize: isTable ? '1.6rem' : '1rem' }}
        >
          {text(view.status)}
        </Typography>
      </Box>

      <Box
        sx={{
          flexShrink: 0,
          minWidth: 0,
          minHeight: 0,
          overflowY: sideBySide ? 'auto' : 'visible',
          justifyContent: 'safe center',
          px: 1,
          pt: 1,
          pb: safeBottomPlus(8),
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        {actions}
        {mySlots && viewer !== null && (
          <SlotGrid
            seat={viewer}
            slots={mySlots}
            columns={view.seats[viewer].slotColumns}
            targets={view.slotTargets}
            onTap={onSlot}
            width={Math.round(64 * scale)}
            text={text}
          />
        )}
        {isTable
          ? tableHint && (
              <Typography variant="body2" color="text.secondary" textAlign="center">
                {tableHint}
              </Typography>
            )
          : view.hand.length > 0 && (
              <HandFan
                cards={view.hand}
                picked={selection.sel.cards}
                dimmed={(card) => view.select === 'one' && !playableAlone(card, view, allowed)}
                onTap={view.select === 'none' ? undefined : selection.tapCard}
              />
            )}
      </Box>
    </Box>
  );
};
