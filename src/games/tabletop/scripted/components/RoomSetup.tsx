/**
 * Before a scripted card game starts in a party room [ID: COMP-TABLETOP-SCRIPT-ROOM-SETUP]
 *
 * The host decides whether it plays or its device is only the table (for the TV) and starts once
 * the number of players fits; everyone else waits.
 */
import React, { useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import PersonAddAltRoundedIcon from '@mui/icons-material/PersonAddAltRounded';
import { useTranslation } from 'react-i18next';
import type { RoomPlayer } from '../../../../modules/party';
import { SetupLayout } from '../../../../components/Layout/SetupLayout';
import { LoadingState } from '../../../../components/common/LoadingState';
import type { AnyGameScript, ScriptOptions } from '../logic/scriptTypes';
import { useHostSeatChoice, type HostSeatChoice } from '../hooks/useHostSeatChoice';
import { playersNeeded } from '../logic/playerCount';
import { ScriptOptionSwitches } from './ScriptOptionSwitches';
import { seatPlayers, type SessionPlayer } from '../logic/session';
import { StartGameBar } from '../../../../components/games/StartGameBar';

interface RoomSetupProps {
  script: AnyGameScript;
  roster: RoomPlayer[];
  isHost: boolean;
  /** Table settings for the match (the host's stored preset). */
  options: ScriptOptions;
  onOptionsChange: (next: ScriptOptions) => void;
  onStart: (players: SessionPlayer[]) => void;
}

export const RoomSetup: React.FC<RoomSetupProps> = ({
  script,
  roster,
  isHost,
  options,
  onOptionsChange,
  onStart,
}) => {
  const { t } = useTranslation();
  // Players the host took out of this match with the chip's X (they stay in the room, #798).
  const [benched, setBenched] = useState<string[]>([]);
  const present = roster.filter((p) => !benched.includes(p.id));
  const guests = present.filter((p) => !p.isHost);
  const [hostSeat, setHostSeat] = useHostSeatChoice(guests.length >= script.minPlayers);
  // A host who only watches in this room has no seat to choose.
  const host = roster.find((p) => p.isHost);
  const tableOnly = !host || hostSeat === 'table';
  const candidates = (tableOnly ? guests : present).map(({ id, name }) => ({ id, name }));
  const benchedPlayers = roster.filter((p) => benched.includes(p.id));
  const players = seatPlayers(script.id, candidates);

  if (!isHost) {
    return <LoadingState label={t('games.tabletop.scripted.setup.waitingForHost')} />;
  }
  return (
    <SetupLayout>
      <Box>
        <Typography variant="h6" fontWeight={800} gutterBottom>
          {t('games.tabletop.scripted.setup.title')}
        </Typography>
        {host && (
          <RadioGroup
            aria-label={t('games.tabletop.scripted.setup.title')}
            value={hostSeat}
            onChange={(_, value) => setHostSeat(value as HostSeatChoice)}
          >
            <FormControlLabel
              value="play"
              control={<Radio />}
              label={t('games.tabletop.scripted.setup.hostPlays')}
            />
            <FormControlLabel
              value="table"
              control={<Radio />}
              label={t('games.tabletop.scripted.setup.tableOnly')}
            />
          </RadioGroup>
        )}
        {tableOnly && (
          <Typography variant="body2" color="text.secondary">
            {t('games.tabletop.scripted.setup.tableOnlyHint')}
          </Typography>
        )}
        <Stack direction="row" gap={0.75} flexWrap="wrap" mt={1} mb={2}>
          {candidates.map((p, i) => (
            <Chip
              key={p.id}
              label={p.name}
              color={i < script.maxPlayers ? 'primary' : 'default'}
              variant={i < script.maxPlayers ? 'filled' : 'outlined'}
              onDelete={() =>
                p.id === host?.id ? setHostSeat('table') : setBenched((b) => [...b, p.id])
              }
            />
          ))}
          {benchedPlayers.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              variant="outlined"
              icon={<PersonAddAltRoundedIcon />}
              onClick={() => setBenched((b) => b.filter((id) => id !== p.id))}
              aria-label={t('games.tabletop.scripted.setup.addBack', { name: p.name })}
              sx={{ opacity: 0.7 }}
            />
          ))}
        </Stack>
        {!players && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {playersNeeded(t, script)}
          </Alert>
        )}
        {players && candidates.length > players.length && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t('games.tabletop.scripted.setup.tooMany', { max: script.maxPlayers })}
          </Alert>
        )}
        <ScriptOptionSwitches script={script} value={options} onChange={onOptionsChange} />
      </Box>
      <StartGameBar
        label={t('games.tabletop.scripted.setup.start')}
        disabled={!players}
        onClick={() => players && onStart(players)}
      />
    </SetupLayout>
  );
};
