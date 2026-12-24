import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { KniffelCategory, KniffelPlayer } from '../logic/types';
import type { KniffelRowDef } from '../logic/kniffelRows';
import { Die3D } from '../../../components/games/Die3D';
import { pieceTint } from '../../../lib/pieceTint';
import { gridLine, potentialFill, scoreNumberSx } from './kniffelBoardStyles';
import { onHover } from '../../../lib/hover';

const rowSx = { display: 'flex', alignItems: 'center', borderBottom: gridLine } as const;

export const KniffelSectionLabel: React.FC<{ label: string }> = ({ label }) => (
  <Box sx={{ px: 1, py: { xs: 0.5, md: 0.25 }, bgcolor: 'action.hover' }}>
    <Typography
      variant="caption"
      sx={{ letterSpacing: 2, textTransform: 'uppercase', color: 'text.secondary' }}
    >
      {label}
    </Typography>
  </Box>
);

interface LabelCellProps {
  label: string;
  hint: string;
  dieFace?: number;
}

const KniffelLabelCell: React.FC<LabelCellProps> = ({ label, hint, dieFace }) => (
  <Box
    sx={{ flex: 2, display: 'flex', alignItems: 'center', gap: 1, p: 1, py: { md: 0 } }}
    title={hint}
  >
    {dieFace && (
      <Die3D
        value={dieFace}
        sx={{
          width: { xs: 24, md: 20 },
          height: { xs: 24, md: 20 },
          fontSize: { xs: '1rem', md: '0.8rem' },
          minWidth: { xs: 24, md: 20 },
        }}
      />
    )}
    <Box>
      <Typography variant="body2" fontWeight="bold">
        {label}
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: { xs: 'none', sm: 'block', md: 'none' } }}
      >
        {hint}
      </Typography>
    </Box>
  </Box>
);

interface ScoreCellProps {
  playerIdx: number;
  /** Rendered text, or null for an empty cell. */
  value: string | null;
  clickable: boolean;
  highlight: boolean;
  /** What the dice are worth here; shown in a highlighted empty cell. */
  potential?: string;
  onClick: () => void;
  /** Name for party "tap here" markers (`data-room-target`). */
  target?: string;
  /** Accessible name: category and player. */
  label: string;
}

export const KniffelScoreCell: React.FC<ScoreCellProps> = ({
  playerIdx,
  value,
  clickable,
  highlight,
  potential,
  onClick,
  target,
  label,
}) => {
  const { t } = useTranslation();
  const scored = value !== null;
  const offered = highlight && !scored ? potential : undefined;
  const spoken = offered ? t('games.kniffel.cell_worth', { points: offered }) : value;
  return (
    <Box
      component="button"
      type="button"
      data-room-target={target}
      aria-label={spoken === null ? label : `${label}: ${spoken}`}
      disabled={!clickable}
      onClick={onClick}
      sx={{
        appearance: 'none',
        border: 0,
        borderLeft: gridLine,
        m: 0,
        font: 'inherit',
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'primary.main',
          outlineOffset: -2,
        },
        flex: 1,
        minWidth: 50,
        p: 1,
        py: { md: 0.125 },
        textAlign: 'center',
        cursor: clickable ? 'pointer' : 'default',
        fontWeight: scored ? 'bold' : 'normal',
        color: highlight || scored ? 'text.primary' : 'text.disabled',
        bgcolor: (theme) =>
          highlight ? potentialFill(theme) : scored ? pieceTint(theme, playerIdx) : 'transparent',
        ...onHover(clickable ? { bgcolor: 'action.hover' } : {}),
        ...scoreNumberSx,
      }}
    >
      {value ?? offered ?? '–'}
    </Box>
  );
};

interface RowProps {
  def: KniffelRowDef;
  players: KniffelPlayer[];
  renderCell: (cat: KniffelCategory, idx: number, label: string) => React.ReactNode;
}

export const KniffelRow: React.FC<RowProps> = ({ def, players, renderCell }) => {
  const { t } = useTranslation();
  const label = t(`games.kniffel.cat.${def.category}`, def.label);
  return (
    <Box sx={rowSx}>
      <KniffelLabelCell
        label={label}
        hint={t(`games.kniffel.hint.${def.category}`, def.hint)}
        dieFace={def.dieFace}
      />
      {players.map((p, idx) => (
        <React.Fragment key={p.id}>
          {renderCell(def.category, idx, `${label}, ${p.name}`)}
        </React.Fragment>
      ))}
    </Box>
  );
};

export const KniffelSumRow: React.FC<{ label: string; values: (number | string)[] }> = ({
  label,
  values,
}) => (
  <Box sx={{ ...rowSx, bgcolor: 'action.hover' }}>
    <Box sx={{ flex: 2, p: 1, py: { md: 0.125 } }}>
      <Typography variant="body2" fontWeight="bold">
        {label}
      </Typography>
    </Box>
    {values.map((val, idx) => (
      <Box
        key={idx}
        sx={{
          flex: 1,
          minWidth: 50,
          textAlign: 'center',
          p: 1,
          py: { md: 0.125 },
          borderLeft: gridLine,
          fontWeight: 'bold',
          ...scoreNumberSx,
        }}
      >
        {val}
      </Box>
    ))}
  </Box>
);

interface BonusRowProps {
  players: KniffelPlayer[];
  /** Points per further Kniffel (house rules 50, international 100). */
  points: number;
  canScore: (playerIdx: number) => boolean;
  onClick: (playerIdx: number) => void;
}

/** Extra-Kniffel bonus: custom row because it can be scored several times. */
export const KniffelBonusRow: React.FC<BonusRowProps> = ({
  players,
  points,
  canScore,
  onClick,
}) => {
  const { t } = useTranslation();
  return (
    <Box sx={rowSx}>
      <KniffelLabelCell
        label={t('games.kniffel.cat.kniffel_bonus')}
        hint={t('games.kniffel.hint.kniffel_bonus', { points })}
      />
      {players.map((p, idx) => {
        const count = p.scores.kniffel_bonus;
        const can = canScore(idx);
        return (
          <KniffelScoreCell
            key={p.id}
            playerIdx={idx}
            value={count ? `${count}x (${points})` : null}
            clickable={can}
            highlight={can}
            potential={`+${points}`}
            onClick={() => onClick(idx)}
            label={`${t('games.kniffel.cat.kniffel_bonus')}, ${p.name}`}
          />
        );
      })}
    </Box>
  );
};
