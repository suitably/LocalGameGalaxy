/**
 * The end of a round, on one device and in a party room: who was voted out, who the imposters
 * were and the word [ID: COMP-IMPOSTER-RESULT]
 */
import React from 'react';
import { Chip, Paper, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { GameOverBanner } from '../../../components/games/GameOverBanner';

interface ImposterResultProps {
  players: { id: string; name: string }[];
  result: {
    imposterIds: string[];
    word: string;
    hint: string;
    /** `null`: a tie, nobody was voted out. */
    kicked: string | null;
    winner: 'IMPOSTERS' | 'NORMAL';
    /** Votes per player id; one device has no single votes. */
    tally?: Record<string, number>;
  };
  /** The buttons for what comes next. */
  children?: React.ReactNode;
}

export const ImposterResult: React.FC<ImposterResultProps> = ({ players, result, children }) => {
  const { t, i18n } = useTranslation();
  const { imposterIds, kicked, tally } = result;
  const isImposter = (id: string) => imposterIds.includes(id);
  const innocentsWon = result.winner === 'NORMAL';
  const imposters = players.filter((p) => isImposter(p.id)).map((p) => p.name);
  // "Anna was the imposter!" already says it when Anna was the only one.
  const onlyImposterCaught = kicked !== null && imposters.length === 1 && isImposter(kicked);

  return (
    <Stack spacing={3} sx={{ textAlign: 'center', py: 2 }}>
      <Paper
        sx={{
          p: 3,
          borderRadius: 3,
          bgcolor: innocentsWon ? 'piece.green' : 'piece.red',
          color: 'piece.contrastText',
          overflowWrap: 'anywhere',
        }}
      >
        <GameOverBanner
          title={
            innocentsWon
              ? t('games.imposter.result.innocents_win')
              : t('games.imposter.result.imposters_win')
          }
          titleProps={{ variant: 'h4', gutterBottom: true, sx: { fontWeight: 'bold' } }}
        >
          <Typography gutterBottom>
            {kicked
              ? t('games.imposter.result.revealed_role', {
                  name: players.find((p) => p.id === kicked)?.name ?? '',
                  role: isImposter(kicked)
                    ? t('games.imposter.result.imposter')
                    : t('games.imposter.result.normal'),
                })
              : t('games.imposter.room.tie')}
          </Typography>
          {!onlyImposterCaught && (
            <Typography variant="h6" component="p" gutterBottom>
              {t('games.imposter.result.imposter_was', {
                count: imposters.length,
                names: new Intl.ListFormat(i18n.language).format(imposters),
              })}
            </Typography>
          )}
          <Typography variant="h6" component="p">
            {t('games.imposter.result.word_was', { word: result.word, hint: result.hint })}
          </Typography>
        </GameOverBanner>
      </Paper>
      {tally && (
        <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center">
          {players.map((p) => (
            <Chip
              key={p.id}
              label={`${p.name} · ${t('games.imposter.room.votes', { count: tally[p.id] ?? 0 })}`}
              color={isImposter(p.id) ? 'error' : 'default'}
              variant={isImposter(p.id) ? 'filled' : 'outlined'}
            />
          ))}
        </Stack>
      )}
      {children && (
        <Stack spacing={1.5} alignItems="center">
          {children}
        </Stack>
      )}
    </Stack>
  );
};
