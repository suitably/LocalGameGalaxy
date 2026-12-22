import React from 'react';
import { Box, Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useIsShortLandscape } from '../../../hooks/useBreakpoint';
import type { KniffelPlayer, KniffelCategory, KniffelRules, KniffelScores } from '../logic/types';
import {
  getUpperSectionSum,
  getUpperSectionBonus,
  getLowerSectionSum,
  getTotalScore,
  kniffelBonusPoints,
} from '../logic/kniffelScoring';
import { LOWER_ROWS, UPPER_ROWS, canScoreKniffelBonus } from '../logic/kniffelRows';
import { pieceTint } from '../../../lib/pieceTint';
import {
  KniffelBonusRow,
  KniffelRow,
  KniffelScoreCell,
  KniffelSectionLabel,
  KniffelSumRow,
} from './KniffelRows';
import { KniffelScoreModal } from './KniffelScoreModal';
import { gridLine, scoreNumberSx } from './kniffelBoardStyles';
import { useKniffelBoardState } from './useKniffelBoardState';
import { onHover } from '../../../lib/hover';

interface KniffelBoardProps {
  players: KniffelPlayer[];
  activePlayerIndex: number;
  possibleScores: Record<KniffelCategory, number>;
  rollCount: number;
  onScoreCategory: (category: KniffelCategory, score: number) => void;
  onSwitchPlayer: (index: number) => void;
  disabled?: boolean;
  showDice: boolean;
  /** Scoring rules (bonus points per further Kniffel); default the house rules. */
  rules?: KniffelRules;
}

type ScoreMap = Record<string, number | null>;
const asMap = (scores: KniffelScores) => scores as unknown as ScoreMap;

export const KniffelBoard: React.FC<KniffelBoardProps> = ({
  players,
  activePlayerIndex,
  possibleScores,
  rollCount,
  onScoreCategory,
  onSwitchPlayer,
  disabled = false,
  showDice,
  rules = 'kniffel',
}) => {
  const { t } = useTranslation();
  const shortLandscape = useIsShortLandscape();
  const board = useKniffelBoardState({
    players,
    activePlayerIndex,
    possibleScores,
    rollCount,
    disabled,
    showDice,
    onScoreCategory,
  });

  const renderCell = (category: KniffelCategory, playerIdx: number, label: string) => {
    const score = players[playerIdx].scores[category];
    const isScored = score !== null;
    const isClickable =
      !disabled && playerIdx === activePlayerIndex && (!showDice || rollCount > 0);
    const highlight = isClickable && showDice && possibleScores[category] > 0 && !isScored;
    return (
      <KniffelScoreCell
        playerIdx={playerIdx}
        value={isScored ? String(score) : null}
        clickable={isClickable}
        highlight={highlight}
        onClick={() => board.handleCellClick(category, playerIdx)}
        target={`kniffel.score.${category}.${playerIdx}`}
        label={label}
      />
    );
  };

  const canScoreBonus = (idx: number) =>
    canScoreKniffelBonus({
      disabled,
      isActivePlayer: idx === activePlayerIndex,
      kniffelScore: players[idx].scores.kniffel,
      showDice,
      rollCount,
      possibleBonus: possibleScores.kniffel_bonus,
    });

  const upperSums = players.map((p) => getUpperSectionSum(asMap(p.scores)));
  const upperBonus = players.map((p) => getUpperSectionBonus(asMap(p.scores)));

  const renderRows = (defs: typeof UPPER_ROWS) =>
    defs.map((def) => (
      <KniffelRow key={def.category} def={def} players={players} renderCell={renderCell} />
    ));

  return (
    // `clip` (not `hidden`) keeps the rounded corners without making the Paper the sticky scroll root.
    <Paper sx={{ borderRadius: 2, overflow: 'clip' }}>
      <Box
        sx={{
          display: 'flex',
          borderBottom: gridLine,
          // Sideways phone: the board scrolls in its own column, keep the player columns in view.
          ...(shortLandscape && {
            position: 'sticky',
            top: 0,
            zIndex: 2,
            bgcolor: 'background.paper',
          }),
        }}
      >
        <Box sx={{ flex: 2, p: 1 }} />
        {players.map((p, idx) => {
          const isActive = idx === activePlayerIndex;
          return (
            <Box
              key={p.id}
              component="button"
              type="button"
              aria-current={isActive ? 'true' : undefined}
              onClick={() => onSwitchPlayer(idx)}
              sx={{
                appearance: 'none',
                border: 0,
                m: 0,
                font: 'inherit',
                color: 'inherit',
                '&:focus-visible': {
                  outline: '2px solid',
                  outlineColor: 'primary.main',
                  outlineOffset: -2,
                },
                flex: 1,
                minWidth: 50,
                textAlign: 'center',
                p: 1,
                borderLeft: gridLine,
                bgcolor: (theme) => pieceTint(theme, idx),
                cursor: 'pointer',
                borderBottom: 2,
                borderBottomColor: isActive ? 'primary.main' : 'transparent',
                ...onHover({ bgcolor: (theme) => pieceTint(theme, idx, 0.28) }),
              }}
            >
              <Typography variant="subtitle2" fontWeight="bold">
                {p.name}
              </Typography>
              <Typography variant="h6" sx={scoreNumberSx}>
                {getTotalScore(asMap(p.scores), rules)}
              </Typography>
            </Box>
          );
        })}
      </Box>

      <KniffelSectionLabel label={t('games.kniffel.upper_section')} />
      {renderRows(UPPER_ROWS)}
      <KniffelSumRow label={t('games.kniffel.subtotal')} values={upperSums} />
      <KniffelSumRow
        label={t('games.kniffel.bonus')}
        values={upperBonus.map((b) => (b ? '+35' : '0'))}
      />
      <KniffelSumRow
        label={t('games.kniffel.upper_total')}
        values={upperSums.map((sum, i) => sum + upperBonus[i])}
      />

      <KniffelSectionLabel label={t('games.kniffel.lower_section')} />
      {renderRows(LOWER_ROWS)}
      <KniffelBonusRow
        players={players}
        points={kniffelBonusPoints(rules)}
        canScore={canScoreBonus}
        onClick={board.handleBonusClick}
      />
      <KniffelSumRow
        label={t('games.kniffel.lower_total')}
        values={players.map((p) => getLowerSectionSum(asMap(p.scores), rules))}
      />

      <KniffelScoreModal
        cell={board.selectedCell}
        players={players}
        showDice={showDice}
        possibleScores={possibleScores}
        onConfirm={board.handleScoreConfirm}
        onClose={board.closeModal}
      />
    </Paper>
  );
};
