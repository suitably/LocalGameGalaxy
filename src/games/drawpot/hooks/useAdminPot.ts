/**
 * Host side of a draw pot: status, reset/close/reopen, delete [ID: DRAWPOT-ADMIN-STATE]
 *
 * The admin key comes from this device's hosted list or from the host link's fragment
 * (`#key=…`); a key from a link is remembered once the server accepted it. A stored key goes only
 * to the server its pot is on.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { replacePage } from '../../../lib/webBack';
import { drawPotApi, DrawPotApiError, type DrawPotAdminView } from '../logic/api';
import { deletePot } from '../logic/deletePot';
import { findHosted, saveHosted } from '../logic/localStore';
import { usePotBackend } from './usePotBackend';

type AdminAction = 'reset' | 'close' | 'reopen';

export function useAdminPot(potId: string) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  // links to a companion pot always name its server: one without it means the cloud
  const { backend, server } = usePotBackend();
  const adminKey = useMemo(() => {
    const fromHash = new URLSearchParams(hash.replace(/^#/, '')).get('key');
    return fromHash || findHosted(potId, server)?.adminKey || null;
  }, [hash, potId, server]);
  const [pot, setPot] = useState<DrawPotAdminView | null>(null);
  const [error, setError] = useState<DrawPotApiError['code'] | 'no_key' | null>(
    adminKey ? null : 'no_key',
  );
  const [busy, setBusy] = useState(false);

  const remember = useCallback(
    (view: DrawPotAdminView) => {
      if (!adminKey) return;
      const known = findHosted(potId, server);
      saveHosted({
        id: potId,
        server,
        adminKey,
        title: view.title,
        mode: view.settings.mode,
        createdAt: known?.createdAt ?? view.createdAt,
        expiresAt: view.expiresAt,
      });
    },
    [adminKey, potId, server],
  );

  /** Applies a server answer; never sets state before the request settled. */
  const settle = useCallback(
    (call: Promise<DrawPotAdminView>) =>
      call
        .then((view) => {
          setPot(view);
          setError(null);
          if (!findHosted(potId, server) || hash) remember(view);
        })
        .catch((e: unknown) => setError(e instanceof DrawPotApiError ? e.code : 'network'))
        .finally(() => setBusy(false)),
    [potId, server, hash, remember],
  );

  const run = (call: () => Promise<DrawPotAdminView>) => {
    setBusy(true);
    void settle(call());
  };

  useEffect(() => {
    if (adminKey) void settle(drawPotApi.adminView(backend, potId, adminKey));
  }, [adminKey, backend, potId, settle]);

  const refresh = () => {
    if (adminKey) run(() => drawPotApi.adminView(backend, potId, adminKey));
  };

  const act = (action: AdminAction) => {
    if (adminKey) run(() => drawPotApi.adminAction(backend, potId, adminKey, action));
  };

  async function remove() {
    if (!adminKey) return;
    setBusy(true);
    try {
      await deletePot(backend, potId, adminKey);
    } catch (e) {
      setError(e instanceof DrawPotApiError ? e.code : 'network');
      setBusy(false);
      return;
    }
    replacePage(() => navigate('/games/drawpot', { replace: true }));
  }

  return { pot, backend, adminKey, error, busy, refresh, act, remove };
}
