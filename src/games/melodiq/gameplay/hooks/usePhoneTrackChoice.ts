import { useCallback, useEffect, useRef, useState } from 'react';
import { useClientEngine } from '../../phoneClientContext';
import type { MelodiqParticipant } from '../../types';
import { isWantedByHost } from '../logic/sessionRoster';
import {
  mustReportMicOff,
  trackSelectValue,
  pendingTrackRequest,
  TRACK_ASSIGNED_EVENT,
  type TrackAssignment,
} from '../logic/trackChoice';
import type { LyricsPartChoice } from '../lyrics/LyricsPartContext';

// The host's last `songInfo` may arrive before the lyrics mount.
let lastAssignment: TrackAssignment | null = null;

/** Called by the phone's message router for every `songInfo` with a part. */
export function reportTrackAssignment(assignment: TrackAssignment) {
  lastAssignment = assignment;
  window.dispatchEvent(new CustomEvent(TRACK_ASSIGNED_EVENT, { detail: assignment }));
}

interface Args {
  clientDeviceId?: string;
  activeSessionOverride?: MelodiqParticipant[] | null;
}

/**
 * Phone side of the part choice behind the lyrics' part mics: the singer picks its own part, a
 * spectator joins the song with it. Both send the `track.select` remote command; the host switches this phone's singer
 * (`usePeerSessionMessages`) or first adds the phone to its singer list (`useHostPhoneJoin`). The
 * wanted part is asked for again until the host's `songInfo` reports it, because a joining phone
 * gets its singer (on P1) only after the list change. Re-sent after a reconnect, too.
 *
 * `leave` turns the phone's mic off (`micOff` of the engine, which closes the microphone at once)
 * and tells the host with `session.join_mode`, so the lane disappears there; the score so far stays.
 */
export function usePhoneTrackChoice({
  clientDeviceId,
  activeSessionOverride,
}: Args): LyricsPartChoice {
  const { sendClientCommand, isConnected, micOff, setMicOff } = useClientEngine();
  const [assignment, setAssignment] = useState<TrackAssignment | null>(() => lastAssignment);
  const desiredRef = useRef<number | null>(null);
  // `sendClientCommand` is new on every render; the effects below must not re-run for that
  const commandRef = useRef(sendClientCommand);
  useEffect(() => {
    commandRef.current = sendClientCommand;
  });

  useEffect(() => {
    const onAssigned = (e: Event) => setAssignment((e as CustomEvent<TrackAssignment>).detail);
    window.addEventListener(TRACK_ASSIGNED_EVENT, onAssigned);
    return () => window.removeEventListener(TRACK_ASSIGNED_EVENT, onAssigned);
  }, []);

  // `songInfo` means the host has a player for this phone; it sings unless hidden or unlisted.
  const singing =
    !micOff &&
    !!assignment?.singing &&
    (!activeSessionOverride || isWantedByHost(activeSessionOverride, [clientDeviceId]));
  const current = singing ? assignment : null;

  const send = useCallback((index: number, trackCount: number) => {
    const value = trackSelectValue(index, trackCount);
    if (value) commandRef.current('track.select', value);
  }, []);

  const select = useCallback(
    (index: number, trackCount: number) => {
      desiredRef.current = index;
      setMicOff(false);
      if (singing) {
        setAssignment((prev) => {
          lastAssignment = prev && { ...prev, trackIndex: index };
          return lastAssignment;
        });
      }
      send(index, trackCount);
    },
    [send, setMicOff, singing],
  );

  const leave = useCallback(() => {
    desiredRef.current = null;
    setMicOff(true);
  }, [setMicOff]);

  const reportMicOff = isConnected && mustReportMicOff(micOff, assignment);
  useEffect(() => {
    if (reportMicOff) commandRef.current('session.join_mode', { mode: 'spectator' });
    // `assignment`: a host that reports this phone singing once more is told again
  }, [reportMicOff, assignment]);

  // A joining phone first gets a singer on the host's default part: ask for the wanted one again.
  useEffect(() => {
    const pending = pendingTrackRequest(desiredRef.current, current);
    desiredRef.current = pending;
    if (pending !== null && current) send(pending, current.tracks.length);
  }, [current, send]);

  const wasConnectedRef = useRef(isConnected);
  useEffect(() => {
    if (isConnected && !wasConnectedRef.current && current && current.trackIndex > 0) {
      send(current.trackIndex, current.tracks.length);
    }
    wasConnectedRef.current = isConnected;
  }, [isConnected, current, send]);

  return { activeTrack: current ? current.trackIndex : null, select, leave };
}
