import React from 'react';
import { useTranslation } from 'react-i18next';
import type { GuessArtGameRecord, GuessArtRound } from '../logic/types';
import { playerAssignment } from '../logic/playerAssignment';
import { LocalGameEngine } from '../logic/engine';
import { guessArtPublisher } from '../logic/guessArtMailbox';
import { NotificationSettingsButton } from '../../../components/push/NotificationSettingsButton';
import {
  ShareSessionLinksDialog,
  useSessionSharing,
  buildShareSessionDialogProps,
  type SessionPlayerItem,
} from '../../../modules/sharing';

interface SharePlayerLinksDialogProps {
  open: boolean;
  onClose: () => void;
  game: GuessArtGameRecord | null;
  round?: GuessArtRound | null;
  onPlayerChanged?: () => void;
}

export const SharePlayerLinksDialog: React.FC<SharePlayerLinksDialogProps> = ({
  open,
  onClose,
  game,
  round,
  onPlayerChanged,
}) => {
  const { t } = useTranslation();

  const { buildPlayerLink, buildPlayerQrLink, markPlayerRemote, markPlayerLocal } =
    useSessionSharing({
      game,
      basePath: '/games/guessart',
      buildSnapshot: (updatedPlayers) => ({
        game: { ...game!, players: updatedPlayers },
        round: round || null,
      }),
      onPlayerChanged,
      updateGameDetails: LocalGameEngine.updateGameDetails.bind(LocalGameEngine),
      publishSync: (gameId) => guessArtPublisher.request(gameId),
    });

  const isPlayerLocal = (playerId: string) => !game || playerAssignment.isLocal(game, playerId);

  const sharedProps = buildShareSessionDialogProps(
    game,
    isPlayerLocal,
    buildPlayerLink,
    markPlayerRemote,
    markPlayerLocal,
    open,
    onClose,
    t('guessart.shareLinksTitle'),
    `GuessArt - "${game?.name || t('guessart.untitled')}"`,
  );
  if (!sharedProps) return null;

  return (
    <ShareSessionLinksDialog
      {...sharedProps}
      buildQrLink={buildPlayerQrLink}
      shareMessageText={(player: SessionPlayerItem, link: string) =>
        `🎨 ${t('common.shareMessage', { name: player.name, link })}`
      }
      descriptionText={t('guessart.shareLinksDesc')}
      notificationSlot={<NotificationSettingsButton />}
    />
  );
};
