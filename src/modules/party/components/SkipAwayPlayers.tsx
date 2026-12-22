/**
 * The host goes on without a player who is away [ID: PARTY-SKIP-AWAY]
 *
 * A game that waits for every player, or for one player's turn, would wait for one who left
 * (also the player of a lost host device). The device that runs the game offers to skip what
 * that player owes; their seat stays, so they take part again when they come back.
 */
import React, { useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { universalPartyManager } from '../logic/universalPartyManager';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';

/** Right after the page opened nobody has been heard yet (presence pings every 3 s). */
export const LISTEN_FIRST_MS = 6000;

interface Props {
  roomId: string;
  /** The players the game may be waiting for. */
  players: readonly { id: string; name: string }[];
  /** What the game waits on right now; a skip pressed for it is not offered again. */
  step: string;
  onSkip: (playerId: string) => void;
}

export const SkipAwayPlayers: React.FC<Props> = ({ roomId, players, step, onSkip }) => {
  const { t } = useTranslation();
  // Checks again every 2 s.
  const { now } = usePartyRoomHealth(roomId);
  const [openedAt] = useState(() => Date.now());
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  if (now - openedAt < LISTEN_FIRST_MS) return null;
  const away = players.filter(
    (p) => !universalPartyManager.isPresent(p.id) && !skipped.includes(`${step}|${p.id}`),
  );
  if (away.length === 0) return null;
  return (
    <Stack spacing={1} sx={{ mb: 2 }}>
      {away.map(({ id, name }) => (
        <Alert
          key={id}
          severity="info"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                setSkipped((done) => [...done, `${step}|${id}`]);
                onSkip(id);
              }}
            >
              {t('party.away.skip', { name })}
            </Button>
          }
        >
          {t('party.away.text', { name })}
        </Alert>
      ))}
    </Stack>
  );
};
