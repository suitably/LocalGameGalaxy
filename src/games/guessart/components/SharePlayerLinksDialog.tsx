import React, { useState, useEffect } from 'react';

import { useTranslation } from 'react-i18next';
import type { GuessArtGameRecord, GuessArtRound } from '../logic/types';
import { playerAssignment } from '../logic/playerAssignment';
import { LocalGameEngine } from '../logic/engine';
import { guessArtMailbox } from '../logic/guessArtMailbox';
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
  const [fetchedRound, setFetchedRound] = useState<GuessArtRound | null>(null);
  const activeRound = round || fetchedRound;

  useEffect(() => {
    if (!round && game) {
      LocalGameEngine.getGameSnapshot(game.id)
        .then((snap) => {
          if (snap.round) {
            setFetchedRound(snap.round);
          }
        })
        .catch((e) => console.warn('[SharePlayerLinksDialog] Failed to fetch round:', e));
    }
  }, [game, round]);

  const { buildPlayerLink, buildPlayerQrLink, markPlayerRemote, markPlayerLocal } =
    useSessionSharing({
      game,
      basePath: '/games/guessart',
      buildSnapshot: (updatedPlayers) => ({
        game: { ...game!, players: updatedPlayers },
        round: activeRound || round || null,
      }),
      onPlayerChanged,
      updateGameDetails: LocalGameEngine.updateGameDetails.bind(LocalGameEngine),
      publishSync: guessArtMailbox.publish.bind(guessArtMailbox),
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
    t('guessart.shareLinksTitle', 'Mitspieler-Links & Benachrichtigungen'),
    `GuessArt - "${game?.name || 'Spiel'}"`,
  );
  if (!sharedProps) return null;

  return (
    <ShareSessionLinksDialog
      {...sharedProps}
      buildQrLink={buildPlayerQrLink}
      shareMessageText={(player: SessionPlayerItem, link: string) =>
        `🎨 ${t('common.shareMessage', {
          name: player.name,
          link,
          defaultValue: `Hallo ${player.name}! Hier ist dein Mitspieler-Link: ${link}`,
        })}`
      }
      descriptionText={t(
        'guessart.shareLinksDesc',
        'Sobald ein Link oder QR-Code geteilt wird, wird der Spieler als Remote markiert. Mitspieler spielen auf ihrem Smartphone mit und empfangen Push-Benachrichtigungen.',
      )}
      notificationSlot={<NotificationSettingsButton />}
    />
  );
};
