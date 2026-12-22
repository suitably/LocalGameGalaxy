/**
 * "Played tonight" in the party lobby [ID: COMP-PARTY-PLAYED-TONIGHT]
 *
 * The songs and tabletop games the hosts of this room used, for devices with a paired server:
 * "Add to my library" lets the own server fetch an item from its source.
 */
import React, { useEffect, useState } from 'react';
import { Box, Button, Card, List, ListItem, Typography } from '@mui/material';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  downloadPlayedSong,
  hasPairedServer,
  libraryActionOf,
  ownSongIds,
  usePlayedTonight,
  type PlayedSong,
  type PlayedTabletopGame,
} from '../../../modules/party';

type Progress = 'busy' | 'started' | 'failed';

export const PartyPlayedTonightCard: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // followed on every device, so the list is kept and passed on even where it is not shown
  const items = usePlayedTonight(roomId).filter(
    (item): item is PlayedSong | PlayedTabletopGame =>
      item.type === 'song' || item.type === 'tabletop',
  );
  const paired = hasPairedServer();
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const hasSongs = items.some((item) => item.type === 'song');

  useEffect(() => {
    if (!paired || !hasSongs) return;
    let cancelled = false;
    void ownSongIds().then((ids) => {
      if (!cancelled) setOwned(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [paired, hasSongs, items.length]);

  if (!paired || items.length === 0) return null;

  const add = async (item: PlayedSong | PlayedTabletopGame) => {
    const action = libraryActionOf(item);
    if (action?.type === 'workshop') {
      navigate(`/games/tabletop?workshop=${encodeURIComponent(action.workshopId)}`);
      return;
    }
    if (action?.type !== 'song') return;
    setProgress((p) => ({ ...p, [item.id]: 'busy' }));
    const next = await downloadPlayedSong(action.song).then(
      (): Progress => 'started',
      (): Progress => 'failed',
    );
    setProgress((p) => ({ ...p, [item.id]: next }));
  };

  return (
    <Card variant="outlined" sx={{ p: 2, mt: 2, borderRadius: 3 }}>
      <Box display="flex" alignItems="center" gap={1.5}>
        <HistoryRoundedIcon color="primary" />
        <Typography variant="subtitle1" fontWeight={800}>
          {t('party.playedTonight.title')}
        </Typography>
      </Box>
      <List dense disablePadding>
        {items.map((item) => {
          const state = progress[item.id];
          return (
            <ListItem key={item.id} disableGutters sx={{ gap: 1, flexWrap: 'wrap' }}>
              <Box flex={1} minWidth={160}>
                <Typography variant="body2" fontWeight={700}>
                  {item.type === 'song' ? item.title : item.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {item.type === 'song' ? item.artist : item.author}
                </Typography>
              </Box>
              {owned.has(item.id) || state === 'started' ? (
                <Typography variant="caption" color="text.secondary">
                  {t(
                    owned.has(item.id)
                      ? 'party.playedTonight.owned'
                      : 'party.playedTonight.started',
                  )}
                </Typography>
              ) : (
                libraryActionOf(item) && (
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={state === 'busy'}
                    onClick={() => void add(item)}
                  >
                    {t('party.playedTonight.add')}
                  </Button>
                )
              )}
              {state === 'failed' && (
                <Typography role="alert" variant="caption" color="error" width="100%">
                  {t('party.playedTonight.failed')}
                </Typography>
              )}
            </ListItem>
          );
        })}
      </List>
    </Card>
  );
};
