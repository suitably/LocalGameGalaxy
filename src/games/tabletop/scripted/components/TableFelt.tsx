/**
 * The green middle of the table: round, piles or round result, and what to do now [ID: COMP-TABLETOP-SCRIPT-FELT]
 *
 * Only the cards scroll when there is too little room. The line that says what to do stays below
 * them, outside the part that scrolls (#2530).
 */
import React from 'react';
import { alpha, Box, Chip, Stack, Typography } from '@mui/material';
import type { CardId } from '../logic/cardDeck';
import type { ScriptView } from '../logic/scriptTypes';
import type { ScriptTextFn } from '../hooks/useScriptText';
import { currentTextScale } from '../../../../lib/textSize';
import { RoundSummaryPanel } from './RoundSummaryPanel';
import { TablePiles } from './TablePiles';

interface TableFeltProps {
  view: ScriptView;
  names: string[];
  text: ScriptTextFn;
  /** The shared table for the TV: everything larger. */
  large: boolean;
  /** It stands beside the seats and the own cards instead of between them. */
  sideBySide: boolean;
  myTurn: boolean;
  target: CardId | null;
  onTarget: (card: CardId) => void;
}

export const TableFelt: React.FC<TableFeltProps> = ({
  view,
  names,
  text,
  large,
  sideBySide,
  myTurn,
  target,
  onTarget,
}) => (
  <Box
    sx={(theme) => ({
      // As high as its content if the seats can give way, see `CardTable`.
      flex: '1 1 auto',
      minHeight: sideBySide ? 0 : 'min(11rem, 30dvh)',
      mx: 1,
      my: sideBySide ? 1 : 0,
      borderRadius: 4,
      bgcolor: alpha(theme.palette.success.main, 0.14),
      border: '1px solid',
      borderColor: 'divider',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      overflow: 'hidden',
    })}
  >
    <Box
      sx={{
        flex: '0 1 auto',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1,
        p: 1.5,
        // Room for the cards that are dealt in from below, or a scrollbar would flash up.
        pb: 2,
        overflowY: 'auto',
      }}
    >
      {view.info.length > 0 && (
        <Stack direction="row" gap={0.75} flexWrap="wrap" justifyContent="center">
          {view.info.map((item, i) => (
            <Chip key={i} label={text(item)} size={large ? 'medium' : 'small'} color="primary" />
          ))}
        </Stack>
      )}
      {view.summary ? (
        <RoundSummaryPanel summary={view.summary} names={names} text={text} large={large} />
      ) : (
        <TablePiles
          piles={view.piles}
          names={names}
          targets={view.targets}
          target={target}
          onTarget={onTarget}
          text={text}
          cardWidth={Math.round((large ? 104 : 64) * currentTextScale())}
        />
      )}
      {myTurn && !view.summary && <Chip color="primary" label={text({ key: 'yourTurn' })} />}
    </Box>
    <Typography
      role="status"
      aria-live="polite"
      data-testid="table-status"
      textAlign="center"
      fontWeight={800}
      sx={{ flexShrink: 0, px: 1.5, pb: 1.5, fontSize: large ? '1.6rem' : '1rem' }}
    >
      {text(view.status)}
    </Typography>
  </Box>
);
