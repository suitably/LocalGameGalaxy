/**
 * Host: hand the room over to a standby host, or choose the backup device [ID: COMP-PARTY-HOST-HANDOVER] (ADR-0015)
 *
 * Shown to the host while another player's device could host too (it runs the host app and
 * announces its listener). After the handover every device connects to the new host by itself.
 */
import React, { useState } from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { standbyHosts, universalPartyManager } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { PartyStandbyChoice } from './PartyStandbyChoice';

export const PartyHostHandover: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { amIHost, roomId, roomState } = lobby;
  const [targetId, setTargetId] = useState<string | null>(null);
  const candidates = amIHost && roomState ? standbyHosts(roomState) : [];
  if (!roomState || candidates.length === 0) return null;
  const target = candidates.find((p) => p.id === targetId);
  const name = target?.name ?? '';
  // The music games keep their own state on the host device (#1241): say what a handover loses.
  const game = roomState.status === 'in_game' ? roomState.activeGame : null;
  const musicNote =
    game === 'melodiq' || game === 'melodiq-notes'
      ? ` ${t(`party.handover.music.${game}`, { name })}`
      : '';

  return (
    <Card
      variant="outlined"
      sx={{
        px: 2,
        py: 1.5,
        mb: 2,
        borderRadius: 3,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
      }}
    >
      <Typography variant="body2" color="text.secondary">
        {t('party.handover.hint')}
      </Typography>
      <Box display="flex" flexWrap="wrap" gap={1}>
        {candidates.map((player) => (
          <Button
            key={player.id}
            size="small"
            variant="outlined"
            startIcon={<SwapHorizRoundedIcon />}
            onClick={() => setTargetId(player.id)}
            sx={{ fontWeight: 'bold', borderRadius: 2 }}
          >
            {t('party.handover.button', { name: player.name })}
          </Button>
        ))}
      </Box>
      <PartyStandbyChoice room={roomState} candidates={candidates} />
      <ConfirmDialog
        open={target !== undefined}
        title={t('party.handover.confirmTitle')}
        message={t('party.handover.confirmMessage', { name }) + musicNote}
        confirmText={t('party.handover.confirm')}
        cancelText={t('common.cancel')}
        onConfirm={() => {
          if (target) universalPartyManager.handOverHost(roomId, target.id);
          setTargetId(null);
        }}
        onCancel={() => setTargetId(null)}
      />
    </Card>
  );
};
