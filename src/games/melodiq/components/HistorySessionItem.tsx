import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Typography,
  Checkbox,
  Avatar,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Divider,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import { type HistorySession } from '../hooks/useHistory';
import { formatDate } from '../../../lib/utils/formatDate';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import { piecePalette } from '../../../lib/themeTokens';
import { singerColor } from '../logic/singerColor';

interface HistorySessionItemProps {
  session: HistorySession;
  selected: boolean;
  onToggle: () => void;
}

/** One played song in the history with its per-player scores. */
export const HistorySessionItem: React.FC<HistorySessionItemProps> = ({
  session,
  selected,
  onToggle,
}) => {
  const { t, i18n } = useTranslation();
  return (
    <Accordion sx={{ mb: 1, bgcolor: 'action.disabledBackground', borderRadius: 2 }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Box sx={{ display: 'flex', alignItems: 'center', width: '100%' }}>
          <Checkbox checked={selected} onClick={(e) => e.stopPropagation()} onChange={onToggle} />
          <Avatar
            sx={{
              width: 40,
              height: 40,
              bgcolor: 'action.selected',
              color: 'text.primary',
              mr: 2,
            }}
          >
            {session.song?.cover ? (
              <img
                src={session.song.cover as string}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <MusicNoteIcon />
            )}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0, mr: 2 }}>
            <Typography noWrap fontWeight="bold">
              {session.song?.title || t('melodiq.history_unknown_song')}
            </Typography>
            <Typography noWrap variant="body2" color="text.secondary">
              {session.song?.artist || t('melodiq.history_unknown_artist')}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
            {formatDate(session.date, i18n.language)}
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0, pb: 2, px: 2 }}>
        <Divider sx={{ mb: 1 }} />
        {session.players.map((player, idx) => (
          <Box
            key={idx}
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              py: 0.5,
              px: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <PlayerAvatar
                name={player.profile?.name}
                color={player.profile ? singerColor(player.profile.hue) : 'action.selected'}
                size={24}
                sx={{
                  color: player.profile ? piecePalette.contrastText : 'text.primary',
                  fontSize: '0.75rem',
                  fontWeight: 'normal',
                }}
              />
              <Typography variant="body2">
                {player.profile?.name || t('melodiq.history_unknown_player')}
              </Typography>
            </Box>
            <Typography
              variant="body2"
              fontWeight="bold"
              sx={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {t('melodiq.history_points', { score: player.score.toLocaleString(i18n.language) })}
            </Typography>
          </Box>
        ))}
      </AccordionDetails>
    </Accordion>
  );
};
