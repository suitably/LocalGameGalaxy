/**
 * The host goes on without a player who is away [ID: PARTY-SKIP-AWAY]
 *
 * A game that waits for every player, or for one player's turn, would wait for one who left
 * (also the player of a lost host device). The device that runs the game offers to skip what
 * that player owes; their seat stays, so they take part again when they come back.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { universalPartyManager } from '../logic/universalPartyManager';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';

/** Nobody counts as away until this device has listened this long (presence pings every 3 s). */
export const LISTEN_FIRST_MS = 6000;

/** What a skip costs, said before it happens (`party.away.effect.<game>`). */
type SkipEffect =
  | 'imposter'
  | 'gartic'
  | 'storyteller'
  | 'guessart'
  | 'knister'
  | 'qwixx'
  | 'kniffel'
  | 'cards'
  | 'skat'
  | 'cabo';

interface Props {
  roomId: string;
  /**
   * The players the game is waiting for. `helperId`: who may move for them; while that person
   * is present, the game is not waiting for an away player.
   */
  players: readonly { id: string; name: string; helperId?: string }[];
  /** What the game waits on right now; a skip pressed for it is not offered again. */
  step: string;
  effect: SkipEffect;
  onSkip: (playerId: string) => void;
}

/** When the page last became visible: a locked phone heard nobody. */
function useAwakeSince(): number {
  const [since, setSince] = useState(() => Date.now());
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'visible') setSince(Date.now());
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return since;
}

export const SkipAwayPlayers: React.FC<Props> = ({ roomId, players, step, effect, onSkip }) => {
  const { t } = useTranslation();
  // Checks again every 2 s.
  const { now, offline } = usePartyRoomHealth(roomId);
  const [offlineAt, setOfflineAt] = useState(0);
  const awakeSince = useAwakeSince();
  const [done, setDone] = useState({ step, ids: [] as string[] });
  const [asked, setAsked] = useState<string | null>(null);
  // The same step key can come round again (the next turn of the same player).
  if (done.step !== step) {
    setDone({ step, ids: [] });
    setAsked(null);
  }
  // While offline everybody seems away, and after it the pings have to arrive first.
  if (offline && offlineAt !== now) setOfflineAt(now);
  const since = Math.max(awakeSince, offlineAt, universalPartyManager.hearingRoomSince());
  const listening = !offline && now - since >= LISTEN_FIRST_MS;
  const away = listening
    ? players.filter(
        (p) =>
          !universalPartyManager.isPresent(p.id) &&
          !(p.helperId && universalPartyManager.isPresent(p.helperId)) &&
          !done.ids.includes(p.id),
      )
    : [];
  // A question about a player who came back is over; it does not return by itself.
  if (asked && !away.some((p) => p.id === asked)) setAsked(null);
  if (away.length === 0) return null;
  const pending = away.find((p) => p.id === asked);
  return (
    <Stack spacing={1} sx={{ mb: 2 }}>
      {away.map(({ id, name }) => (
        <Alert
          key={id}
          severity="info"
          action={
            <Button color="inherit" size="small" onClick={() => setAsked(id)}>
              {t('party.away.skip', { name })}
            </Button>
          }
        >
          {t('party.away.text', { name })}
        </Alert>
      ))}
      <ConfirmDialog
        open={!!pending}
        title={t('party.away.skip', { name: pending?.name })}
        message={t(`party.away.effect.${effect}`, { name: pending?.name })}
        confirmText={t('party.away.confirm')}
        onCancel={() => setAsked(null)}
        onConfirm={() => {
          if (!pending) return;
          setDone({ step, ids: [...done.ids, pending.id] });
          setAsked(null);
          onSkip(pending.id);
        }}
      />
    </Stack>
  );
};
