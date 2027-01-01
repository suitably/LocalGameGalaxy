/**
 * Says that a game over days has to be shared once more [ID: MODULES-SHARING-SHARE-AGAIN]
 *
 * Without a key a game exchanges nothing with other devices (ADR 0009, #2520): every player would
 * wait for a move that never comes. That is a game from before #662 that nobody shared since, or a
 * device that opened a link without the key. Only the host is sent to the share dialog: two players
 * who send each other a link at the same time would end up with each other's key.
 */
import React from 'react';
import { Alert, Button } from '@mui/material';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import { useTranslation } from 'react-i18next';
import type { SeatedGame, SeatedPlayer } from '../player-management';
import { useRoomKey } from '../sync/useRoomKey';

interface ShareAgainNoticeProps {
  game: Omit<SeatedGame, 'players'> & { players: (SeatedPlayer & { name: string })[] };
  isPlayerLocal: (playerId: string) => boolean;
  /** This device hosts the game, so it sends the links. */
  isHost: boolean;
  onOpenShare: () => void;
}

export const ShareAgainNotice: React.FC<ShareAgainNoticeProps> = ({
  game,
  isPlayerLocal,
  isHost,
  onOpenShare,
}) => {
  const { t } = useTranslation();
  const roomKey = useRoomKey(game.id);
  // `isRemote`: a player whose turn is played here for once still has their own device.
  const playsElsewhere = game.players.some((p) => p.isRemote || !isPlayerLocal(p.id));
  if (roomKey || !playsElsewhere) return null;
  return (
    <Alert severity="warning" role="status" sx={{ borderRadius: 2, mb: 1, flexShrink: 0 }}>
      {isHost
        ? t('common.shareAgainHost')
        : t('common.shareAgainGuest', { name: game.players[0]?.name })}
      {isHost && (
        <Button
          variant="outlined"
          color="inherit"
          startIcon={<ShareRoundedIcon />}
          onClick={onOpenShare}
          sx={{ display: 'flex', minHeight: 44, mt: 1 }}
        >
          {t('common.shareAgainButton')}
        </Button>
      )}
    </Alert>
  );
};
