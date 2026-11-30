import {
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { practiceKey, type SongResult } from '../logic/songResults';

/** Rows shown at most; the fastest speeds come first. */
export const PRACTICE_ROWS = 5;

interface PracticeBestsProps {
  /** The song's practice bests, fastest speed first. */
  rows: SongResult[];
  /** `practiceKey`s of the rows to highlight. */
  highlight: ReadonlySet<string>;
  /** Chip text on a highlighted row. */
  badge: string;
}

const numeric = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;

/**
 * Best whole-song practice run per player and speed (#899), apart from the leaderboard. A run
 * that just set a best always shows, also when it is slower than the rows the limit keeps.
 */
export function PracticeBests({ rows, highlight, badge }: PracticeBestsProps) {
  const { t, i18n } = useTranslation();
  const k = (key: string) => t(`games.melodiq_notes.stage.${key}`);
  const top = rows.slice(0, PRACTICE_ROWS);
  const shown = [...top, ...rows.slice(PRACTICE_ROWS).filter((r) => highlight.has(practiceKey(r)))];
  return (
    <Stack spacing={0.5} alignItems="center" sx={{ pt: 1 }}>
      <Typography variant="subtitle2" fontWeight={700}>
        {k('leaderboard.practice_title')}
      </Typography>
      <Table size="small" sx={{ width: 'auto' }}>
        <TableHead>
          <TableRow>
            <TableCell>{k('leaderboard.player')}</TableCell>
            <TableCell align="right">{k('leaderboard.speed')}</TableCell>
            <TableCell align="right">{k('results.accuracy')}</TableCell>
            <TableCell align="right">{k('results.score')}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {shown.map((r) => (
            <TableRow key={practiceKey(r)} selected={highlight.has(practiceKey(r))}>
              <TableCell>
                {r.player ?? t('games.melodiq_notes.stage.player', { no: r.seat })}
                <Typography component="span" variant="body2" color="text.secondary">
                  {` · ${k(`instruments.${r.inst}`)}`}
                </Typography>
                {highlight.has(practiceKey(r)) && (
                  <Chip size="small" color="success" label={badge} sx={{ ml: 1 }} />
                )}
              </TableCell>
              <TableCell align="right" sx={numeric}>
                {Math.round((r.speed ?? 1) * 100)} %
              </TableCell>
              <TableCell align="right" sx={numeric}>
                {Math.round(r.accuracy * 100)} %
              </TableCell>
              <TableCell align="right" sx={numeric}>
                {r.score.toLocaleString(i18n.language)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Stack>
  );
}
