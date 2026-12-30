import React from 'react';
import {
  Card,
  CardContent,
  Chip,
  IconButton,
  List,
  ListItem,
  ListItemSecondaryAction,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material';
import DeleteRoundedIcon from '@mui/icons-material/DeleteRounded';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../../lib/utils/formatDate';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useLastShown } from '../../../hooks/useLastShown';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import type { StoryGameRecord } from '../types';
import { clickableProps } from '../../../lib/a11y';
import { onHover } from '../../../lib/hover';

interface SavedStoriesCardProps {
  games: StoryGameRecord[];
  onResumeGame: (id: string) => void;
  onDeleteGame: (id: string) => void;
}

export const SavedStoriesCard: React.FC<SavedStoriesCardProps> = ({
  games,
  onResumeGame,
  onDeleteGame,
}) => {
  const { t, i18n } = useTranslation();
  const [pendingDeleteId, setPendingDeleteId] = React.useState<string | null>(null);
  const asked = useLastShown(games.find((g) => g.id === pendingDeleteId));

  const nameOf = (g: StoryGameRecord) => g.name || t('games.storyteller.title');
  // stories without a name differ only in this line
  const detailsOf = (g: StoryGameRecord) =>
    `${g.players.map((p) => p.name).join(', ')} • ${formatDate(g.updatedAt, i18n.language)}`;

  return (
    <Card variant="outlined">
      <CardContent sx={{ p: SETUP_CARD_PADDING }}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
          {t('storyteller.savedStories')}
        </Typography>

        <List dense disablePadding>
          {games.map((g) => (
            <ListItem
              key={g.id}
              sx={{
                bgcolor: 'action.hover',
                borderRadius: 2,
                mb: 1,
                cursor: 'pointer',
                ...onHover({ bgcolor: 'action.selected' }),
              }}
              {...clickableProps(() => onResumeGame(g.id))}
            >
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2" fontWeight={700}>
                      {nameOf(g)}
                    </Typography>
                    <Chip
                      size="small"
                      label={
                        g.status === 'completed'
                          ? t('storyteller.completed')
                          : `${t('storyteller.turnLabel')} ${g.turnNumber}`
                      }
                      color={g.status === 'completed' ? 'success' : 'info'}
                      sx={{ height: 20, fontSize: '0.75rem' }}
                    />
                  </Stack>
                }
                secondary={detailsOf(g)}
              />
              <ListItemSecondaryAction>
                <IconButton
                  size="small"
                  edge="end"
                  aria-label={t('storyteller.deleteSavedAria')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDeleteId(g.id);
                  }}
                >
                  <DeleteRoundedIcon fontSize="small" />
                </IconButton>
              </ListItemSecondaryAction>
            </ListItem>
          ))}
        </List>
      </CardContent>
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title={t('storyteller.deleteSavedTitle')}
        message={
          asked
            ? t('storyteller.deleteSavedMessage', {
                name: nameOf(asked),
                details: detailsOf(asked),
              })
            : ''
        }
        confirmText={t('common.delete')}
        confirmColor="error"
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => {
          if (pendingDeleteId) onDeleteGame(pendingDeleteId);
          setPendingDeleteId(null);
        }}
      />
    </Card>
  );
};
