/**
 * "Played tonight" in the party lobby [ID: COMP-PARTY-PLAYED-TONIGHT]
 *
 * The songs and tabletop games the hosts of this room used, for devices with a paired server:
 * "Add to my library" lets the own server fetch an item from its source, and the card says how the
 * download ended (#2282).
 */
import React, { useEffect, useState } from 'react';
import { Box, Button, Card, List, ListItem, Typography } from '@mui/material';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  hasPairedServer,
  libraryActionOf,
  ownSongIds,
  standbyHosts,
  startPlayedDownload,
  useOwnShare,
  usePlayedDownloads,
  usePlayedTonight,
  type PlayedSong,
  type PlayedTabletopGame,
  type PartyRoomState,
} from '../../../modules/party';
import { PartyLibraryOfferButtons } from './PartyLibraryOfferButtons';

interface Props {
  roomId: string;
  /** The room while this device hosts it: offers the library to guests with a host of their own. */
  hostRoom?: PartyRoomState | null;
}

export const PartyPlayedTonightCard: React.FC<Props> = ({ roomId, hostRoom }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // followed on every device, so the list is kept and passed on even where it is not shown
  const items = usePlayedTonight(roomId).filter(
    (item): item is PlayedSong | PlayedTabletopGame =>
      item.type === 'song' || item.type === 'tabletop',
  );
  const paired = hasPairedServer();
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const downloads = usePlayedDownloads();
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

  const { share } = useOwnShare(Boolean(hostRoom) && items.length > 0);
  const guests = share && hostRoom ? standbyHosts(hostRoom) : [];

  if (!paired || items.length === 0) return null;

  const add = (item: PlayedSong | PlayedTabletopGame) => {
    const action = libraryActionOf(item);
    if (action?.type === 'workshop') {
      navigate(`/games/tabletop?workshop=${encodeURIComponent(action.workshopId)}`);
      return;
    }
    if (action?.type === 'song') void startPlayedDownload(action.song);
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
          const download = downloads[item.id];
          const isOwned = owned.has(item.id) || download?.state === 'done';
          const failed = !isOwned && download?.state === 'failed';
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
              {isOwned || download?.state === 'running' ? (
                <Typography variant="caption" color="text.secondary">
                  {t(isOwned ? 'party.playedTonight.owned' : 'party.playedTonight.running')}
                </Typography>
              ) : (
                libraryActionOf(item) && (
                  <Button size="small" variant="outlined" onClick={() => add(item)}>
                    {t(failed ? 'party.playedTonight.retry' : 'party.playedTonight.add')}
                  </Button>
                )
              )}
              {failed && (
                <Typography
                  role="alert"
                  variant="caption"
                  color="error"
                  width="100%"
                  sx={{ overflowWrap: 'anywhere' }}
                >
                  {t('party.playedTonight.failed')} {download.reason}
                </Typography>
              )}
            </ListItem>
          );
        })}
      </List>
      {guests.length > 0 && <PartyLibraryOfferButtons roomId={roomId} guests={guests} />}
    </Card>
  );
};
