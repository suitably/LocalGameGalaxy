import React from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar, Box, Chip, Typography } from '@mui/material';
import EmojiEventsIcon from '@mui/icons-material/EmojiEventsRounded';
import StarIcon from '@mui/icons-material/StarRounded';
import { RankedPlayerRow } from '../../../../components/games/RankedPlayerList';
import { useIsPhone } from '../../../../hooks/useBreakpoint';
import { pieceColorForHue } from '../../logic/singerColor';
import type { ScoreBoardPlayer } from '../logic/scoreBoardRanking';

interface ScoreBoardSessionRowProps {
  player: ScoreBoardPlayer;
  rank: number;
}

const tabularNums = { fontVariantNumeric: 'tabular-nums' } as const;

/** One singer's row in the session ranking; the winner is marked by trophy, size and a primary outline. */
export const ScoreBoardSessionRow: React.FC<ScoreBoardSessionRowProps> = ({ player, rank }) => {
  const { t, i18n } = useTranslation();
  const isPhone = useIsPhone();
  const isWinner = rank === 1;
  const pieceKey = pieceColorForHue(player.config.hue);

  return (
    <RankedPlayerRow
      size="large"
      highlighted={isWinner}
      name={player.config.name}
      score={Math.round(player.score).toLocaleString(i18n.language)}
      leading={
        <>
          <Box
            sx={{
              width: 56,
              height: 56,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mr: { xs: 1, md: 2 },
            }}
          >
            {isWinner ? (
              <EmojiEventsIcon sx={{ fontSize: 48, color: 'primary.text' }} />
            ) : (
              <Typography variant="h4" sx={{ color: 'text.secondary', ...tabularNums }}>
                #{rank}
              </Typography>
            )}
          </Box>
          <Avatar
            sx={(theme) => ({
              bgcolor: theme.palette.piece[pieceKey],
              color: theme.palette.piece.contrastText,
              width: isWinner ? 64 : 48,
              height: isWinner ? 64 : 48,
              mr: 2,
              fontSize: isWinner ? '1.5rem' : '1.25rem',
              fontWeight: 700,
              border: 1,
              borderColor: 'divider',
            })}
          >
            {player.config.name.substring(0, 1).toUpperCase()}
          </Avatar>
        </>
      }
      detail={
        <>
          {player.isNewRecord && isPhone && (
            // No room for the words beside trophy, avatar and score (#1398): the star carries them
            <StarIcon
              role="img"
              aria-hidden={false}
              titleAccess={t('melodiq.scoreboard.personal_best')}
              sx={{ color: 'primary.text', display: 'block' }}
            />
          )}
          {player.isNewRecord && !isPhone && (
            <Chip
              icon={<StarIcon sx={{ fontSize: '1rem !important' }} />}
              label={t('melodiq.scoreboard.personal_best')}
              size="small"
              sx={{
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
                fontWeight: 700,
                maxWidth: '100%',
                height: 'auto',
                '& .MuiChip-label': { whiteSpace: 'normal', py: 0.25 },
                '& .MuiChip-icon': { color: 'primary.contrastText' },
              }}
            />
          )}
          {player.loadingHistory && (
            <Typography variant="caption" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
              {t('melodiq.scoreboard.synchronizing')}
            </Typography>
          )}
        </>
      }
    />
  );
};
