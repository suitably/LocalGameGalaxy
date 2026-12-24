/**
 * "Played recently": one row of compact tiles, only once something was played [ID: COMP-HUB-RECENT]
 */
import React from 'react';
import { Box, Card, CardActionArea, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { HubGameIcon, type HubGame } from './HubGameIcon';
import type { RecentGame } from './hubSections';

export const HubRecentGames: React.FC<{
  games: RecentGame<HubGame>[];
  onOpen: (game: HubGame) => void;
  /** Opens the game saved on this device. */
  onContinue: (game: HubGame) => void;
}> = ({ games, onOpen, onContinue }) => {
  const { t } = useTranslation();
  if (games.length === 0) return null;
  return (
    <Box component="section" sx={{ mb: 3 }}>
      <Typography variant="h6" component="h2" fontWeight={800} sx={{ mb: 1.5 }}>
        {t('hub.recent.title')}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: { xs: 1, sm: 2 },
          maxWidth: { sm: 640 },
        }}
      >
        {games.map(({ entry, saved }) => (
          <Card key={entry.id}>
            <CardActionArea
              onClick={() => (saved ? onContinue(entry) : onOpen(entry))}
              sx={{
                height: '100%',
                // Phones: room for the longest single words ("Schwimmen", "Whisperword").
                px: { xs: 0, sm: 0.5 },
                py: 1.25,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-start',
                gap: 0.75,
                textAlign: 'center',
              }}
            >
              <HubGameIcon game={entry} compact />
              <Typography
                variant="caption"
                component="h3"
                sx={{
                  maxWidth: '100%',
                  fontWeight: 700,
                  lineHeight: 1.25,
                  letterSpacing: 0,
                  hyphens: 'auto',
                  overflowWrap: 'anywhere',
                }}
              >
                {t(entry.titleKey, entry.title)}
              </Typography>
              {saved && (
                <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.25 }}>
                  {t('hub.recent.continue')}
                </Typography>
              )}
            </CardActionArea>
          </Card>
        ))}
      </Box>
    </Box>
  );
};
