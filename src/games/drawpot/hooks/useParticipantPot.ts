/**
 * Participant side of a draw pot: load, pick own name (secret santa), draw, remember
 * [ID: DRAWPOT-PARTICIPANT-STATE]
 *
 * An id only this pot's server knows (`participantId.ts`) identifies the participant. The server
 * enforces the draw limit and decides which draws count: each answer replaces the locally stored draws
 * (`saveHistory`), so a reset by the host reaches the device. The stored draws show again when
 * the pot is gone or the device is offline.
 *
 * A draw whose answer got lost keeps its request id: the next tap asks for the same draw again
 * instead of a second one, unless a reload already shows it (#1761).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { generateUUID } from '../../../lib/uuid';
import { drawPotApi, DrawPotApiError, type DrawPotPublicView, type DrawRecord } from '../logic/api';
import { findHistory, isResetByHost, saveHistory, type PotHistory } from '../logic/localStore';
import { ownParticipantId, participantIdFor } from '../logic/participantId';
import { viewPot } from '../logic/viewPot';
import { usePotBackend } from './usePotBackend';

export function useParticipantPot(potId: string) {
  const [pot, setPot] = useState<DrawPotPublicView | null>(null);
  // links to a companion pot always name its server: one without it means the cloud
  const { backend, server } = usePotBackend();
  const [history, setHistory] = useState<PotHistory | undefined>(() => findHistory(potId, server));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<DrawPotApiError['code'] | null>(null);
  const [drawError, setDrawError] = useState<DrawPotApiError['code'] | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [revealing, setRevealing] = useState<DrawRecord | null>(null);
  const [identityId, setIdentityId] = useState<string | null>(null);
  /** Numbers the loads; a view asked for before the answer on show (`applied`) is dropped. */
  const requests = useRef({ last: 0, applied: 0 });
  /** Request id of the draw whose answer is still unknown. */
  const unanswered = useRef<string | null>(null);

  const remember = useCallback(
    (view: DrawPotPublicView, draws: DrawRecord[]) => {
      const identity = view.entries?.find((e) => e.id === draws[0]?.identityId)?.label;
      setHistory(
        saveHistory({
          potId,
          server,
          title: view.title,
          mode: view.settings.mode,
          identityLabel: identity,
          draws,
        }),
      );
    },
    [potId, server],
  );

  /** Loads the pot; state changes only after the request settled. */
  const load = useCallback(() => {
    const request = ++requests.current.last;
    const outdated = () => request < requests.current.applied;
    return viewPot(backend, potId)
      .then((view) => {
        if (outdated()) return;
        requests.current.applied = request;
        // nothing drawn under the device id: from now on (and before a draw) the pot's own id
        if (view.myDraws.length === 0) ownParticipantId(potId, server);
        setPot(view);
        setLoadError(null);
        remember(view, view.myDraws);
        if (unanswered.current && view.myDraws.some((d) => d.requestId === unanswered.current)) {
          unanswered.current = null;
          setDrawError(null);
        }
      })
      .catch((e: unknown) => {
        if (!outdated()) setLoadError(e instanceof DrawPotApiError ? e.code : 'network');
      })
      .finally(() => setLoading(false));
  }, [backend, potId, server, remember]);

  /** Every load asked for so far is outdated from now on. */
  const dropPendingLoads = useCallback(() => {
    requests.current.applied = ++requests.current.last;
  }, []);

  useEffect(() => {
    void load();
    // a page left open shows a reset as soon as the participant returns to it
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      // a late answer must not overwrite what the page stores when it is opened again
      dropPendingLoads();
    };
  }, [load, dropPendingLoads]);

  const refresh = () => {
    setLoading(true);
    void load();
  };

  async function draw() {
    if (drawing || !pot) return;
    setDrawing(true);
    setDrawError(null);
    setRevealing(null);
    try {
      unanswered.current ??= generateUUID();
      const res = await drawPotApi.draw(backend, potId, {
        participantId: participantIdFor(potId, server) ?? ownParticipantId(potId, server),
        identityId: identityId ?? undefined,
        requestId: unanswered.current,
      });
      unanswered.current = null;
      dropPendingLoads();
      setPot(res.pot);
      remember(res.pot, res.pot.myDraws);
      setRevealing(res.draw);
      setIdentityId(null);
    } catch (e) {
      const err = e instanceof DrawPotApiError ? e : new DrawPotApiError('network', 0);
      setDrawError(err.code);
      if (err.payload?.myDraws) remember(pot, err.payload.myDraws);
      // a refusal is an answer; after a failed connection or server the draw may exist
      const lost = err.code === 'network' || err.status >= 500;
      if (!lost) unanswered.current = null;
      if (lost || ['identity_taken', 'empty', 'closed'].includes(err.code)) refresh();
    } finally {
      setDrawing(false);
    }
  }

  const draws = history?.draws ?? [];
  const santa = pot?.settings.mode === 'secret-santa';
  const canDraw =
    !!pot &&
    !pot.closed &&
    pot.drawsLeft !== 0 &&
    pot.remainingCount > 0 &&
    (!santa || draws.length === 0);
  // a reset also discards the result on show
  const shownReveal = draws.some((d) => d.at === revealing?.at) ? revealing : null;

  return {
    pot,
    history,
    draws,
    resetByHost: !!history && isResetByHost(history),
    loading,
    loadError,
    drawError,
    drawing,
    canDraw,
    santa,
    identityId,
    setIdentityId,
    revealing: shownReveal,
    finishReveal: () => setRevealing(null),
    draw,
    refresh,
  };
}
