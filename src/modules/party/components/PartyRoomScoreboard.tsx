/**
 * Shared scoreboard of dice games in a party room [ID: PARTY-ROOM-SCOREBOARD]
 *
 * Every device shows it (own entry filled, players still to act highlighted). The connecting
 * state lives in `PartyRoomStatus`.
 */
import React from 'react';
import { Chip, Stack } from '@mui/material';

export interface ScoreboardEntry {
  id: string;
  name: string;
  score: number;
  /** Still has to act (place the roll, finish the turn, …). */
  pending?: boolean;
}

export const PartyRoomScoreboard: React.FC<{ entries: ScoreboardEntry[]; myId?: string }> = ({
  entries,
  myId,
}) => (
  <Stack direction="row" gap={0.75} flexWrap="wrap" justifyContent="center" mb={1}>
    {entries.map((e) => (
      <Chip
        key={e.id}
        variant={e.id === myId ? 'filled' : 'outlined'}
        color={e.pending ? 'warning' : 'default'}
        label={`${e.name} · ${e.score}`}
        sx={{ fontWeight: 700 }}
      />
    ))}
  </Stack>
);
