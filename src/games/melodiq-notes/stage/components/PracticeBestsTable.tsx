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
import { isFreshBest, practiceSpeeds, type PracticeRow } from '../logic/practiceBests';
import { speedPercent, type SongResult } from '../logic/songResults';

interface PracticeBestsTableProps {
  rows: PracticeRow[];
  /** What the run that just finished stored; its new bests are marked. */
  runs: SongResult[];
}

const numeric = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;

/** Best accuracy per player and practice speed for the song on stage (#899); stage only. */
export function PracticeBestsTable({ rows, runs }: PracticeBestsTableProps) {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.melodiq_notes.stage.practice_bests.${key}`);
  const speeds = practiceSpeeds(rows);
  return (
    <Stack spacing={0.5} alignItems="center" sx={{ maxWidth: '100%' }}>
      <Typography variant="subtitle1" fontWeight={700}>
        {k('title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {k('hint')}
      </Typography>
      <Stack sx={{ maxWidth: '100%', overflowX: 'auto' }}>
        <Table size="small" sx={{ width: 'auto' }}>
          <TableHead>
            <TableRow>
              <TableCell>{t('games.melodiq_notes.stage.leaderboard.player')}</TableCell>
              {speeds.map((s) => (
                <TableCell key={s} align="right" sx={numeric}>
                  {`${s} %`}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map(({ key, latest, bests }) => {
              const freshAt = bests.find((b) => isFreshBest(b, runs));
              return (
                <TableRow key={key} selected={!!freshAt}>
                  <TableCell>
                    {latest.player ?? t('games.melodiq_notes.stage.player', { no: latest.seat })}
                    <Typography component="span" variant="body2" color="text.secondary">
                      {` · ${t(`games.melodiq_notes.stage.instruments.${latest.inst}`)}`}
                    </Typography>
                    {freshAt && (
                      <Chip
                        size="small"
                        color="success"
                        label={t('games.melodiq_notes.stage.leaderboard.new_best')}
                        sx={{ ml: 1 }}
                      />
                    )}
                  </TableCell>
                  {speeds.map((s) => {
                    const best = bests.find((b) => speedPercent(b.speed) === s);
                    return (
                      <TableCell
                        key={s}
                        align="right"
                        sx={{ ...numeric, fontWeight: best && best === freshAt ? 700 : undefined }}
                      >
                        {best ? `${Math.round(best.accuracy * 100)} %` : '–'}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Stack>
    </Stack>
  );
}
